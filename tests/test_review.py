import unittest, time, copy
from unittest.mock import patch
from backend.main import app, sessions, ROOT, run_pdf
from backend.terms import reconcile, answer, Extraction, extract
from fastapi.testclient import TestClient

def client():
    return TestClient(app,headers={'X-KFS':'1'})
def pair(folder=''):
    return [(ROOT/'samples'/folder/file).read_bytes() for file in ('kfs.pdf','agreement.pdf')]
def upload(c,files):
    return c.post('/api/start',files={key:(key+'.pdf',v,'application/pdf') for key,v in zip(('kfs','agreement'),files)})
class Cases(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.docs=list(map(run_pdf,pair()))
    def setUp(self):
        sessions.clear()
        self.c=client()
    def begin(self):
        token=self.c.post('/api/start?sample=true').json()['id']
        self.c.headers['X-Review']=token
        return token
    def test_sample(self):
        self.begin()
        r=self.c.get('/api/review').json()['result']
        self.assertEqual((r['net'],r['total'],r['diff']),(9500000,10800000,1300000))
        self.assertEqual([v[1:] for v in r['scenarios']],[[9500000,10800000],[9150000,10800000],[9500000,11150000]])
        self.assertEqual(r['fees'][1]['refs'][0]['page'],2)
        self.assertTrue(r['fees'][1]['refs'][0]['box'])
        self.assertTrue(self.c.get('/api/page/1/2').content.startswith(b'\x89PNG'))
        for q,expect in [('Is the fee included?','unclear'),('How much reaches my account?','₹95,000'),('What if I switch banks?','outstanding')]:
            self.assertIn(expect,self.c.post('/api/ask',json={'q':q}).json()['msg'])
        self.assertIn('₹2,000',self.c.post('/api/ask',json={'q':'switch','balance':'50,000'}).json()['msg'])
        self.assertEqual(self.c.post('/api/ask',json={'q':'switch','balance':'-12'}).status_code,422)
    def test_clean_and_missing(self):
        for folder in ('clean','missing'):
            self.c.headers['X-Review']=upload(self.c,pair(folder)).json()['id']
            r=self.c.get('/api/review').json()['result']
            self.assertEqual([f['status'] for f in r['fees']],['Matches'])
            self.assertEqual(r['net'],14700000 if folder=='missing' else 7350000)
            self.assertEqual(r['total'],None if folder=='missing' else 8000000)
    def test_uploaded_new_amount(self):
        import tempfile,subprocess,sys,os
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run([os.getenv('PDF_PYTHON',sys.executable),'-c',"from backend.generate import *;make(Path("+repr(tmp)+"),fee='7,000')"],check=True)
            self.c.headers['X-Review']=upload(self.c,pair(tmp)).json()['id']
            self.assertEqual(self.c.get('/api/review').json()['result']['net'],9300000)
    def test_conflict(self):
        docs=copy.deepcopy(self.docs)
        for row in docs[1][0]:row['text']=row['text'].replace('5,000','4,000')
        r=reconcile(docs)
        self.assertIsNone(r['net'])
        self.assertEqual(r['fees'][0]['status'],'Amounts differ')
        self.assertEqual([(a['doc'],a['page']) for a in r['fees'][0]['refs']],[(0,1),(1,1)])
    def test_included(self):
        docs=copy.deepcopy(self.docs)
        row=dict(text='Service fee ₹3,500 included in instalments.',page=1,box=None)
        docs[0][0].append(row)
        docs[1][1]=[row]
        r=reconcile(docs)
        self.assertEqual((r['upfront'],r['separate'],r['scenarios']),(500000,0,[]))
    def test_gap(self):
        docs=copy.deepcopy(self.docs)
        docs[0][0]=[a for a in docs[0][0] if 'Fees' not in a['text']]
        r=reconcile(docs)
        self.assertIsNone(r['net'])
        self.assertEqual(r['fees'][1]['status'],'Could not verify')
    def test_quote(self):
        model=Extraction(terms=[dict(field='other',quote='fake fee ₹1',value='1',page=1)])
        facts,gaps=extract(self.docs[0],0,model)
        self.assertNotIn('other',facts)
        self.assertTrue(gaps)
    def test_isolation(self):
        key=self.begin()
        self.assertEqual(client().get('/api/review',headers={'X-Review':key}).status_code,410)
        self.assertEqual(self.c.delete('/api/review').status_code,200)
        self.assertEqual(self.c.get('/api/page/0/1').status_code,410)
        sessions[self.begin()]['end']=time.monotonic()-1
        self.assertEqual(self.c.get('/api/review').status_code,410)
    def test_bad_pdf(self):
        self.assertEqual(upload(self.c,[b'not pdf']*2).status_code,422)
        self.c.headers['X-Review']=upload(self.c,[b'%PDF-broken',pair()[1]]).json()['id']
        self.assertIn('PDF',self.c.get('/api/review').json()['error'])
    def test_provider_failure(self):
        with patch('backend.providers.analyze',side_effect=ValueError('Featherless timed out')):
            self.c.headers['X-Review']=self.c.post('/api/start?sample=true&live=true').json()['id']
            self.assertIn('timed out',self.c.get('/api/review').json()['error'])
            self.begin()
            self.assertIn('result',self.c.get('/api/review').json())
    def test_static(self):
        self.assertIn('app.js',self.c.get('/').text)
        for f in ('app.js','app.css'):self.assertEqual(self.c.get('/'+f).status_code,200)
        self.assertEqual(self.c.get('/backend/.env').status_code,404)
    def test_four_dashboard_cases(self):
        for case, expected in [('sample',9500000),('clean',7350000),('missing',14700000),('conflict',None)]:
            token=self.c.post('/api/start?sample=true&case='+case).json()['id']
            result=self.c.get('/api/review',headers={'X-Review':token}).json()['result']
            self.assertEqual(result['case'],case)
            self.assertEqual(result['net'],expected)
            if case=='conflict':
                self.assertEqual(result['fees'][0]['status'],'Amounts differ')
                self.assertIn('₹6,500',result['fees'][0]['question'])
            for i in range(2):
                data=self.c.get(f'/api/sample/{case}/{i}')
                self.assertEqual(data.content,pair('' if case=='sample' else case)[i])
        self.assertEqual(self.c.get('/api/sample/other/0').status_code,422)
    def test_crossed_pairs(self):
        self.c.headers['X-Review']=upload(self.c,[pair()[0],pair('clean')[1]]).json()['id']
        self.assertIn('references differ',self.c.get('/api/review').json()['error'])
