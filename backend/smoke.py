"""Manual opt-in smoke checks. Uses only fictional text and local synthetic speech."""
import argparse, json, subprocess, tempfile, re
from pathlib import Path
import httpx
from dotenv import set_key
from . import providers as p

def check_model():
    if not p.KEY: raise ValueError('Featherless key missing.')
    auth={'Authorization':'Bearer '+p.KEY}
    models=httpx.get('https://api.featherless.ai/v1/models',headers=auth,timeout=25)
    models.raise_for_status()
    ids=[m['id'] for m in models.json()['data']]
    if not p.MODEL:
        compatible=[m for m in ids if re.search(r'^Qwen/Qwen[.\d]+-(?:7|8|4|14)B(?:-Instruct)?$',m)]
        if not compatible: raise ValueError('Choose a model ID from your account and set FEATHERLESS_MODEL.')
        p.MODEL=sorted(compatible,key=lambda x:('7B-Instruct' not in x,x))[0]
    if p.MODEL not in ids: raise ValueError('Configured model is absent from the model catalogue.')
    data=p.analyze([[{'text':'Processing fee: ₹500 deducted upfront from the loan.','page':1}]])
    if not any(t.field=='processing' and t.value in ('500','500.00') and t.quote in 'Processing fee: ₹500 deducted upfront from the loan.' for t in data.terms):
        raise ValueError('Synthetic extraction did not match. Check model choice.')
    print('Verified Featherless extraction with',p.MODEL)
    set_key(str(Path(__file__).with_name('.env')),'FEATHERLESS_MODEL',p.MODEL)

def check_voice(lang,wav):
    if not p.VOICE: raise ValueError('Gnani key missing.')
    with tempfile.TemporaryDirectory() as d:
        if not wav:
            if lang!='en-IN': raise ValueError('Provide synthetic Hindi WAV with --wav.')
            wav=Path(d)/'question.wav'
            subprocess.run(['say','-o',str(wav),'--file-format=WAVE','--data-format=LEI16@16000','What happens if I switch banks?'],check=True)
        t=p.speech(wav.read_bytes(),lang)
        if not re.search('bank|बैंक',t,re.I): raise ValueError('Speech check did not recognize the word bank.')
    print('Verified transcription',lang)
    set_key(str(Path(__file__).with_name('.env')),'GNANI_VERIFIED_LANGUAGES',','.join(sorted(set(p.LANGS+[lang]))))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--lang',choices=['en-IN','hi-IN'],default='en-IN')
    parser.add_argument('--wav',type=Path)
    args=parser.parse_args()
    failed=False
    for name,check in [('Featherless',check_model),('Gnani',lambda:check_voice(args.lang,args.wav))]:
        try: check()
        except Exception as e:
            failed=True
            print(name,str(e) if type(e)==ValueError else type(e).__name__)
    raise SystemExit(int(failed))
