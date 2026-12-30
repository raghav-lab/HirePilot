"""Fetch only public vacancies. This worker has no access to a HirePilot vault."""
import argparse,csv,re,json,os,sys,tempfile,html
from pathlib import Path
from server import parse

def safe(s):
 s=str(s or '').strip()
 return "'"+s if s.startswith(('=','-','+','@')) else s
def collect(source,raw):
 provider=source['provider']
 for v in (raw if isinstance(raw,list) else raw['jobs']):
  title=v.get('text') or v.get('title') or ''
  loc=(v.get('categories') or {}).get('location') or v.get('location') or ''
  if isinstance(loc,dict):loc=loc.get('name','')
  url=v.get('applyUrl') or v.get('absolute_url') or v.get('jobUrl') or v.get('hostedUrl') or ''
  if not title or not url.startswith('https://'):continue
  if not any(w.casefold() in title.casefold() for w in source.get('roles',[''])):continue
  if not any(w.casefold() in loc.casefold() for w in source.get('locations',[''])):continue
  desc=html.unescape(v.get('descriptionPlain') or v.get('descriptionText') or v.get('content') or '')
  desc=' '.join(re.sub('<[^>]*>',' ',desc).split())[:4000]
  kind=(v.get('categories') or {}).get('commitment') or v.get('employmentType') or ''
  intern='intern' in (title+' '+kind).lower()
  pay=(v.get('compensation') or {}).get('compensationTierSummary') or ''
  if v.get('salaryRange'):
   sr=v['salaryRange'];pay=' '.join(str(sr.get(k,'')) for k in ['currency','min','max','interval'])
  yield [source['company'],title,loc,'Internship' if intern else kind or 'Unspecified',pay,desc,url,'Review',provider,v.get('id',''),'Confirm eligibility, terms, and pay on the posting.']
def main():
 arg=argparse.ArgumentParser()
 arg.add_argument('config');arg.add_argument('output')
 a=arg.parse_args();rows={};errors=0
 for source in json.loads(Path(a.config).read_text()):
  try:
   result=parse('jobs',json.dumps(source))
   for row in collect(source,result):rows[row[6]]=row
  except Exception as e:
   errors+=1;print('Board unavailable:',source.get('company','unknown'),type(e).__name__,file=sys.stderr)
 if not rows:
  print('No matching vacancies. Previous output unchanged.');return int(bool(errors))
 path=Path(a.output)
 with tempfile.NamedTemporaryFile('w',dir=path.parent,newline='',delete=False,encoding='utf-8') as f:
  writer=csv.writer(f)
  writer.writerow(['Company','Role','Location','Job Type','Salary','Description','URL','Status','Source','Posting ID','Notes'])
  writer.writerows([safe(x) for x in row] for row in rows.values())
 os.replace(f.name,path)
 print(len(rows),'unique jobs written.',errors,'sources failed.')
 return int(bool(errors))
if __name__=='__main__':sys.exit(main())
