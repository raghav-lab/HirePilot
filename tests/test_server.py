import unittest, io, json, zipfile
from unittest.mock import patch,MagicMock
import openpyxl
from fastapi.testclient import TestClient
import server
from server import app,HOST,parse
from discovery import RateLimited
class API(unittest.TestCase):
 def setUp(self):
  self.c=TestClient(app,base_url='http://'+HOST)
  self.h={'Origin':'http://'+HOST,'X-HirePilot':'1'}
 def test_dashboard(self):
  response=self.c.get('/')
  self.assertIn('HirePilot',response.text)
  self.assertEqual(response.headers['cross-origin-opener-policy'],'same-origin-allow-popups')
  self.assertEqual(self.c.get('/server.py').status_code,404)
 def test_origin(self):
  self.assertEqual(self.c.post('/api/resume').status_code,403)
  self.assertEqual(self.c.get('/',headers={'Host':'external.example'}).status_code,403)
 def test_remote_auth_fails_closed_without_credentials_and_database(self):
  c=TestClient(app,base_url='https://remote.example.org')
  headers={'Origin':'https://remote.example.org','X-HirePilot':'1'}
  with patch.dict('os.environ',{'HIREPILOT_AUTH_MODE':'google','GOOGLE_CLIENT_ID':'','GOOGLE_CLIENT_SECRET':''}),patch.object(server,'HOST','remote.example.org'),patch.object(server,'ALLOWED_ORIGIN','https://remote.example.org'),patch.object(server.discovery,'pg',None),patch.object(server.discovery,'database_configured',False):
   self.assertEqual(c.get('/api/session').status_code,503)
   self.assertEqual(c.get('/healthz').status_code,503)
   self.assertEqual(c.post('/api/resume',headers=headers,content=b'not a resume').status_code,503)
 def test_configured_https_origin_and_health(self):
  c=TestClient(app,base_url='http://demo.example.org')
  pg=MagicMock()
  with patch.dict('os.environ',{'HIREPILOT_AUTH_MODE':'google','GOOGLE_CLIENT_ID':'synthetic-client.apps.googleusercontent.com','GOOGLE_CLIENT_SECRET':'synthetic-only-secret'}),patch.object(server,'HOST','demo.example.org'),patch.object(server,'ALLOWED_ORIGIN','https://demo.example.org'),patch.object(server.discovery,'pg',pg),patch.object(server.discovery,'database_configured',True),patch('server.auth.current_user',return_value='synthetic-user'):
   self.assertEqual(c.post('/api/resume',headers={'Origin':'https://demo.example.org','X-HirePilot':'1'},content=b'bad').status_code,422)
   with patch('server.discovery.health',return_value=True):
    self.assertEqual(c.get('/healthz').status_code,200)
   with patch('server.discovery.health',return_value=False):
    response=c.get('/healthz')
    self.assertEqual(response.status_code,503)
    self.assertEqual(response.json(),{'status':'unavailable'})
 def test_sheet(self):
  b=io.BytesIO();w=openpyxl.Workbook()
  w.active.append(['Company','Email']);w.active.append(['Test','hello@example.org']);w.save(b)
  r=self.c.post('/api/sheet',headers=self.h,content=b.getvalue())
  self.assertEqual(r.json()['rows'][1][1],'hello@example.org')
 def test_doc(self):
  b=io.BytesIO()
  with zipfile.ZipFile(b,'w') as f:f.writestr('word/document.xml','<doc xmlns:w="urn:x"><w:p><w:t>Ada</w:t></w:p></doc>')
  self.assertEqual(parse('resume',b.getvalue())['text'],'Ada')
 def test_invalid(self):
  for x in [{'provider':'lever','slug':'../x'},{'provider':'unknown','slug':'abc'}]:
   self.assertEqual(self.c.post('/api/jobs',headers=self.h,json=x).status_code,422)
  self.assertEqual(self.c.post('/api/resume',headers=self.h,content=b'xyz').status_code,422)
 def test_jobs_api_cache_and_retry_headers(self):
  with patch('server.discovery.lookup',return_value=({'jobs':[]},'memory-hit')):
   r=self.c.post('/api/jobs',headers=self.h,json={'provider':'greenhouse','slug':'fixture-board'})
   self.assertEqual(r.status_code,200)
   self.assertEqual(r.headers['x-hirepilot-cache'],'memory-hit')
  with patch('server.discovery.rate_limiter.check',side_effect=RateLimited(17)):
   r=self.c.post('/api/jobs',headers=self.h,json={'provider':'greenhouse','slug':'fixture-board'})
   self.assertEqual(r.status_code,429)
   self.assertEqual(r.headers['retry-after'],'17')
 def test_discovered_search_requires_optional_store(self):
  with patch('server.discovery.pg',None):
   self.assertEqual(self.c.get('/api/discovered-jobs').status_code,503)
 def test_discovered_search_requires_currency_and_salary_period(self):
  store=MagicMock();store.search.return_value=[]
  with patch('server.discovery.pg',store),patch('server.discovery.rate_limiter.check'):
   r=self.c.get('/api/discovered-jobs?q=graduate&location=Pune&salary_min=700000&currency=INR&salary_period=annual')
   self.assertEqual(r.status_code,200)
   store.search.assert_called_once_with('graduate','Pune',700000.0,'INR','annual',100)
   self.assertEqual(self.c.get('/api/discovered-jobs?salary_min=700000&currency=INR').status_code,400)
   self.assertEqual(self.c.get('/api/discovered-jobs?salary_period=fortnightly').status_code,400)
 def test_boards(self):
  with patch('urllib.request.build_opener') as op:
   op.return_value.open.return_value.__enter__.return_value.read.return_value=b'{"jobs":[]}'
   for name in ('lever','greenhouse','ashby'):
    self.assertEqual(parse('jobs',json.dumps(dict(provider=name,slug='sample'))),{'jobs':[]})
    self.assertEqual(parse('jobs',json.dumps(dict(provider='ashby',slug='mistral.ai'))),{'jobs':[]})
 def test_model(self):
  with patch('urllib.request.build_opener') as op:
   op.return_value.open.return_value.__enter__.return_value.read.return_value=b'{"response":"Hello."}'
   self.assertEqual(parse('polish','{"text":"Hi."}')['text'],'Hello.')
class Collector(unittest.TestCase):
 def test_public_feeds(self):
  from collect import collect
  for provider,raw in [('lever',[{'text':'Java Developer','hostedUrl':'https://example.org/a','categories':{'location':'Pune'}}]),('ashby',{'jobs':[{'title':'Java Developer','location':'Pune','applyUrl':'https://example.org/b'}]}),('greenhouse',{'jobs':[{'title':'Java Developer','location':{'name':'Pune'},'absolute_url':'https://example.org/c'}]})]:
   cfg=dict(provider=provider,company='Example',locations=['Pune'])
   found=list(collect(cfg,raw));self.assertEqual(len(found),1)
   self.assertEqual(found[0][7],'Review')
   self.assertEqual(list(collect(dict(cfg,locations=['Delhi']),raw)),[])

class DraftTest(unittest.TestCase):
 def test_local_draft_request(self):
  with patch("server.urllib.request.build_opener") as client:
   client.return_value.open.return_value.__enter__.return_value.read.return_value=b'{"response":"Reviewed draft"}'
   self.assertEqual(parse('draft',json.dumps({'mode':'compose','text':'verified facts'}))['text'],'Reviewed draft')
   req=client.return_value.open.call_args.args[0]
   self.assertEqual(req.full_url,'http://127.0.0.1:11434/api/generate')
   self.assertIn('Never invent',json.loads(req.data)['system'])
 def test_invalid_mode(self):
  with self.assertRaises(ValueError):parse('draft','{"mode":"send","text":"example"}')
