import re, asyncio, json, os, secrets, subprocess, sys, time
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request, UploadFile, HTTPException, Response, BackgroundTasks
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field
from . import providers as api
from .terms import reconcile,answer

ROOT=Path(__file__).resolve().parents[1]
PDF=ROOT/'backend/pdf.py'
TTL=1800
sessions={}
def cleanup():
    for token,s in list(sessions.items()):
        if s['end']<=time.monotonic(): sessions.pop(token,None)
async def sweep():
    while True:
        await asyncio.sleep(15)
        cleanup()
@asynccontextmanager
async def lifespan(app):
    task=asyncio.create_task(sweep())
    yield
    task.cancel()
    sessions.clear()
app=FastAPI(lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)
app.add_middleware(TrustedHostMiddleware,allowed_hosts=['localhost','127.0.0.1','testserver'])
@app.middleware('http')
async def guard(req:Request,call_next):
    if req.method!='GET' and req.headers.get('X-KFS')!='1': return Response(status_code=403)
    if int(req.headers.get('content-length',0))>17000000: return JSONResponse({'detail':'Use PDFs under 8 MB each.'},413)
    resp=await call_next(req)
    resp.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"})
    return resp
@app.exception_handler(ValueError)
async def invalid(req,exc): return JSONResponse({'detail':str(exc)},422)
def run_pdf(data,n=-1):
    try:
        b=subprocess.run([os.getenv('PDF_PYTHON',sys.executable),str(PDF),str(n)],input=data,
                         capture_output=True,timeout=16,check=True,env={'PATH':os.environ['PATH']}).stdout
        if n>=0 and b.startswith(b'\x89PNG'): return b
        result=json.loads(b)
    except (subprocess.SubprocessError,ValueError,OSError):
        raise ValueError('PDF could not be read. Check the PDF dependencies or export a new text PDF.')
    if isinstance(result,dict): raise ValueError(result['error'])
    return result

def process(s):
    try:
        docs=[]
        for i,data in enumerate(s['files']):
            try: docs.append(run_pdf(data))
            except ValueError as e: raise ValueError(('Agreement' if i else 'KFS')+' · '+str(e))
        if s['files'][0]==s['files'][1]: raise ValueError('Choose two different PDFs.')
        if 'loan agreement' in str(docs[0][0]).lower() and 'key facts statement' in str(docs[1][0]).lower():
            raise ValueError('The PDFs look reversed. Swap the two documents.')
        pairs=[re.search(r'Reference FP-(\d+)',str(d[0])) for d in docs]
        if all(pairs) and pairs[0][1]!=pairs[1][1]:
            raise ValueError('The loan references differ. Choose both PDFs from the same sample.')
        s['stage']='Extracting terms'
        models=[api.analyze(p) for p in docs] if s['live'] else (None,None)
        s['stage']='Comparing fees'
        r=reconcile(docs,models)
        s['stage']='Preparing results'
        r.update(case=s.get('case'),sample=s['sample'],live=s['live'],langs=api.LANGS if api.VOICE else [])
        s.update(result=r,stage='Ready')
    except Exception as e:
        s.update(error=str(e) if type(e)==ValueError else 'Analysis failed. Try a new text PDF or local mode.',files=[])
def current(req):
    cleanup()
    token=req.headers.get('X-Review','')
    s=sessions.get(token)
    if not s or s['owner']!=req.cookies.get('owner'): raise HTTPException(410,'Review expired or deleted. Start a new review.')
    return s

@app.get('/api/config')
def config(): return {'live':bool(api.KEY and api.MODEL)}
@app.post('/api/start')
async def start(req:Request,resp:Response,bg:BackgroundTasks,sample:bool=False,live:bool=False,case:str="sample",
                kfs:UploadFile|None=None,agreement:UploadFile|None=None):
    cleanup()
    if len(sessions)>=24: raise ValueError('Review limit reached. Delete a review or wait for expiry.')
    files=[]
    if sample: files=[f.read_bytes() for f in sample_files(case)]
    else:
        for f in (kfs,agreement):
            if f is None: raise ValueError('Select both PDFs.')
            data=await f.read(8000001)
            if len(data)>8000000 or not data.startswith(b'%PDF-'): raise ValueError('Use valid PDFs up to 8 MB each.')
            files.append(data)
    owner=req.cookies.get('owner') or secrets.token_urlsafe(32)
    resp.set_cookie('owner',owner,httponly=True,samesite='strict')
    token=secrets.token_urlsafe(32)
    s=dict(case=case if sample else None,files=files,sample=sample,live=live,owner=owner,end=time.monotonic()+TTL,stage='Reading pages')
    sessions[token]=s
    bg.add_task(process,s)
    return {'id':token}
@app.get('/api/review')
def review(req:Request):
    s=current(req)
    return {k:s[k] for k in ('stage','result','error') if k in s}
@app.delete('/api/review')
def remove(req:Request):
    current(req)
    sessions.pop(req.headers['X-Review'],None)
    return {'deleted':True}
@app.get('/api/page/{doc}/{page}')
def render(req:Request,doc:int,page:int):
    s=current(req)
    if 'result' not in s or doc not in (0,1) or not 1<=page<=s['result']['pages'][doc]: raise HTTPException(404)
    return Response(run_pdf(s['files'][doc],page-1),media_type='image/png')
class Question(BaseModel):
    q:str=Field(max_length=480)
    balance:str|None=Field(default=None,max_length=20)
@app.post('/api/ask')
def ask(req:Request,item:Question):
    s=current(req)
    intent=api.interpret(item.q) if s['live'] and item.balance is None else ''
    msg,refs,calc=answer(s['result'],item.q,item.balance,intent)
    return dict(msg=msg,refs=refs,calc=calc)
@app.post('/api/speech')
def speech(req:Request,audio:UploadFile,lang:str):
    current(req)
    if lang not in api.LANGS: raise ValueError('Speech language has not passed a live check.')
    data=audio.file.read(1100001)
    if len(data)>1100000 or not data.startswith(b'RIFF'): raise ValueError('Record up to 30 seconds of WAV audio.')
    return {'transcript':api.speech(data,lang)}
SAMPLES={'sample':'','clean':'clean','missing':'missing','conflict':'conflict'}
def sample_files(case):
    if case not in SAMPLES: raise ValueError('Unknown sample.')
    return [ROOT/'samples'/SAMPLES[case]/name for name in ('kfs.pdf','agreement.pdf')]

@app.get('/api/sample/{case}/{doc}')
def download(case:str,doc:int):
    if doc not in (0,1): raise HTTPException(404)
    f=sample_files(case)[doc]
    return Response(f.read_bytes(),media_type='application/pdf',headers={'Content-Disposition':f'attachment; filename="{case}-{f.name}"'})

app.mount('/',StaticFiles(directory=ROOT/'public',html=True))
