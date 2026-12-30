'use strict';
const empty=()=>({profile:{skills:'',roles:'Software Engineer, Backend, Developer, Data Analyst',locations:'India, Bengaluru, Hyderabad, Pune, Remote, Gurugram, Noida',ctc:12,stipend:30000,year:2027,years:0},jobs:[],contacts:[],feeds:[]})
const applied=j=>Boolean(j.applied&&j.notes?.trim()&&(!j.attempt||j.attempt.state==='confirmed'&&j.receipt?.trim()))&&['Applied','Assessment','Interview','Offer','Rejected','Withdrawn'].includes(j.status)
const fold=x=>String(x??'').toLowerCase().trim()
const parts=s=>String(s||'').split(/[,;\n]/).map(fold).filter(Boolean)
const norm=s=>fold(s).replace(/bangalore/g,'bengaluru').replace(/gurgaon/g,'gurugram')
function skills(t){
 const list='Java|Python|C++|C#|JavaScript|TypeScript|SQL|HTML|CSS|React|Node.js|Spring Boot|FastAPI|Flask|Django|PostgreSQL|MongoDB|Docker|Linux|AWS|Azure|Git|GitHub Actions|Redis|Kubernetes|REST|Go|Pandas|Machine Learning|NLP|Excel|Power BI|Tableau|PyTorch|TensorFlow|Angular|Vue|MySQL|Bash|CI/CD|pytest|Selenium|Playwright|Kafka|Generative AI|PHP|Ruby|Swift|Kotlin|Rust'
 const s=' '+fold(t).replace(/[^a-z0-9+#./]+/g,' ').replace(/\.(?= |$)/g,'')+' '
 return list.split('|').filter(x=>s.includes(' '+fold(x)+' '))
}
function parseProfile(t){
 const lines=t.split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('HP profile URL '))
 const name=lines.slice(0,4).map(l=>l.split(/\s{2,}|\s*[|•+]|\s+\S+@/)[0].trim()).find(x=>/^[\p{L}.'’-]+(?: [\p{L}.'’-]+){1,4}$/u.test(x)&&!/(resume|curriculum|profile|contact|summary|education|linkedin|github|institute|university|technology|engineer|developer|skills|college|b\.tech)/i.test(x))||''
 const section=pattern=>{
  const start=lines.findIndex(l=>pattern.test(l))
  if(start<0)return ''
  const end=lines.findIndex((l,i)=>i>start&&/^(?:(?:technical|engineering|selected|personal|professional|work|academic|relevant|key) )?(?:skills|projects|education|experience|internships?|achievements|leadership|certifications?|awards|publications|coursework|positions of responsibility|languages|interests|activities|references|hobbies|volunteering|responsibilities)(?: and .*| & .*)?[: ]*$/i.test(l))
  return lines.slice(start+1,end<0?undefined:end).join('\n').slice(0,2400)
 }
 const education=section(/^education:?$/i)||lines.slice(0,14).join('\n')
 const schoolYear=rx=>lines.find(l=>rx.test(l))?.match(/\b(20\d\d)\b/)?.[1]||''
 const degree=lines.map((l,i)=>l.replace(/\s{2,}.*$/,'')+(/Information$|Computer Science and$/i.test(l)?' '+(lines[i+1]||''):'')).join('\n')
 const specialization=degree.match(/^(?:b\.?\s*tech\.?|bachelor of technology|bachelor of engineering)\s+(?:in\s+)?([A-Za-z][A-Za-z &-]{2,75})/im)?.[1]?.trim()||''
 const link=rx=>{const m=t.match(rx);return m?'https://'+m[1].replace(/[.,;]+$/,''):''}
 const grade=education.match(/\bCGPA\s*[:=-]?\s*(10(?:\.0+)?|[0-9](?:\.\d+)?)\s*\/\s*10\b/i)
 return {name,email:t.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0]||'',
 phone:t.match(/(?:\+91[\s-]?)?[6-9](?:[\s-]?\d){9}\b/)?.[0]?.replace(/\s+/g,' ')||'',
 year:education.match(/20\d\d\s*[-–—]\s*(20\d\d)/)?.[1]||t.match(/graduat(?:ing|ion|e)(?: year)?(?: in)?[: ]+(20\d\d)/i)?.[1]||'',
 college:lines.find(x=>/institute of technology|university|college/i.test(x)&&x.length<120&&!/CGPA|\bdegree\b|student at|graduating/i.test(x))?.replace(/\s*20\d\d\s*[-–—].*$/,'').replace(/\s+(?:20\d\d|github|linkedin|\|).*$/i,'')||'',
 github:link(/\b(github\.com\/[a-z\d-]+)\/?(?=[\s|,;)]|$)/i),
 linkedin:link(/\b((?:www\.)?linkedin\.com\/in\/[\w%-]+)\/?(?=[\s|,;)]|$)/i),
 classX:schoolYear(/matriculation|class\s*(?:x|10)\b|10th\b/i),classXII:schoolYear(/senior secondary|class\s*(?:xii|12)\b|12th\b/i),
 specialization,cgpa:grade?.[1]||'',
 projects:section(/^(?:(?:engineering|personal|academic|selected|key|technical) )?projects:?$/i),
 achievements:section(/^(?:achievements|awards)(?: and .*| & .*)?:?$/i),
 skills:skills(lines.filter(x=>!/planned|learning plan|intend to/i.test(x)).join(' ')).join(', ')}
}
function evaluate(j,p){
 let hard=[],check=[],points=0,total=0
 const found=skills(j.desc||''),mine=parts(p.skills),hit=found.filter(x=>mine.includes(fold(x))),gap=found.filter(x=>!mine.includes(fold(x)))
 function add(weight,ratio){total+=weight;points+=weight*ratio}
 if(found.length&&mine.length)add(50,hit.length/found.length)
 if(parts(p.roles).length)add(25,parts(p.roles).some(a=>fold(j.role).includes(a))?1:0)
 if(parts(p.locations).length&&j.location)add(15,parts(p.locations).some(a=>locationMatches(j.location,a))?1:0)
 if(j.type==='Internship'){
  if(!Number(j.pay)||!j.proof)check.push('Verify guaranteed stipend for every month')
  else if(+j.pay<=Math.max(30000,+p.stipend||0))hard.push('Stipend must exceed the monthly floor')
 }else if(+j.pay>0&&+p.ctc>0){add(10,+j.pay>=+p.ctc?1:0);if(+j.pay<+p.ctc)check.push('Below preferred salary')}
 else if(j.type==='Full-time'&&+p.ctc>0)check.push('Salary not disclosed; verify before applying')
 const batches=graduationBatches(j.batch)
 if(batches.length&&p.year&&!batches.includes(+p.year))hard.push('Graduation year mismatch')
 if(j.exp!==''&&j.exp!=null&&+j.exp>+p.years)hard.push('Insufficient experience')
 if(j.start&&(j.type==='Internship'?p.intern:p.start)>j.start)hard.push('Starts before availability')
 return {score:found.length&&mine.length?Math.round(points):null,hit,gap,hard,check}
}
function csv(s){
 let a=[],r=[],v='',inside=false;s=s.replace(/^\uFEFF/,'')
 for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(inside&&s[i+1]==='"'){v+='"';i++}else inside=!inside}
 else if(c===','&&!inside){r.push(v);v=''}else if(c==='\n'&&!inside){a.push([...r,v]);r=[];v=''}else if(c!=='\r')v+=c}
 if(inside)throw Error('Unclosed CSV quotation mark')
 if(v||r.length)a.push([...r,v])
 return a
}
function toCSV(rows){
 return rows.map(r=>r.map(v=>'"'+String(v??'').replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"').join(',')).join('\r\n')
}
function urlok(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}}
const jid=()=>crypto.randomUUID()
function unique(j,k){return (j.url&&k.url&&j.url.split('?')[0].replace(/\/$/,'')===k.url.split('?')[0].replace(/\/$/,'' )&&!/[?]/.test(j.url+k.url))||j.url&&j.url===k.url||fold(j.company)===fold(k.company)&&(j.ref&&k.ref?j.ref===k.ref:norm(j.role)===norm(k.role)&&norm(j.location)===norm(k.location))}
function records(rows,kind,db){
 const clean=s=>fold(s).replace(/[^a-z0-9]/g,'')
 if(!rows?.length||rows.length>10001)throw Error('Choose a sheet with a header and up to 10,000 records')
 const head=rows[0].map(clean),result=[],existing=db[kind];let skipped=0
 for(const row of rows.slice(1)){
  const get=(...names)=>names.map(n=>String(row[head.indexOf(n)]??'').trim()).find(Boolean)||''
  const company=get('company','companyname','organization','employer','organisation')
  if(!company){skipped++;continue}
  if(kind==='contacts'){
   const email=fold(get('email','emailaddress','hremail','emailid','recruiteremail','mail','officialemail','hremailid'))
   if(!/^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)||existing.some(x=>x.email===email)||result.some(x=>x.email===email)){skipped++;continue}
   result.push({id:jid(),company,email,name:get('name','hrname','recruiter','recruitername','contactname'),source:get('source','sourceurl'),notes:get('instructions','notes'),state:'New',restricted:get('contacttype')==='placement_office'||fold(get('acceptsapplicantresumes'))==='false'})
  }else{
   const role=get('role','title','jobtitle','designation'),url=get('url','officialurl','applyurl','link'),raw=get('status'),date=get('applieddate','applied'),notes=get('confirmationreason','notes','reason'),type=/intern/i.test(get('jobtype','type')+' '+role)?'Internship':'Full-time'
   const salary=get('salary','pay','stipend'),pay=get('minlpa','minstipend','minpay')||(/lpa/i.test(salary)?salary.match(/[\d.]+/)?.[0]:'')
   const j={id:jid(),company,role,type,url,ref:get('postingid','jobid','ref'),location:get('location','city'),salary,pay,desc:get('description','desc'),notes,source:get('source')||'Import',status:/excluded|unavailable|closed/i.test(raw)?'Archived':/^(submitted|applied|interview|offer|rejected|assessment|withdrawn)$/i.test(raw)&&date&&notes?(/submitted/i.test(raw)?'Applied':fold(raw).replace(/^./,x=>x.toUpperCase())):/blocked|review|draft|needs|applied|submitted/i.test(raw)?'Review':'Saved',applied:date,proof:get('proof'),exp:get('experience','exp'),batch:get('batch'),start:get('start')}
   if(!role||url&&!urlok(url)||existing.some(x=>unique(j,x))||result.some(x=>unique(j,x))){skipped++;continue}
   result.push(j)
  }
 }
 return {result,skipped}
}
const encoder=new TextEncoder()
async function derive(password,salt){
 let master=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:new Uint8Array(salt),iterations:600000,hash:'SHA-256'},master,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function seal(db,key,salt){
 let iv=crypto.getRandomValues(new Uint8Array(12)),bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(db))))
 let b='';for(let i=0;i<bytes.length;i+=16384)b+=String.fromCharCode(...bytes.slice(i,i+16384))
 return JSON.stringify({v:1,salt:[...salt],iv:[...iv],data:btoa(b)})
}
async function unseal(obj,key){
 const d=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(obj.iv)},key,Uint8Array.from(atob(obj.data),c=>c.charCodeAt(0)))
 return JSON.parse(new TextDecoder().decode(d))
}
function locationMatches(value,query){
 const s=norm(value),q=norm(query)
 if(q==='india')return /\b(india|bengaluru|delhi|noida|gurugram|hyderabad|pune|mumbai|chennai|ahmedabad|kolkata|kochi|jaipur|chandigarh|lucknow|indore|coimbatore|thiruvananthapuram)\b/.test(s)
 return s.includes(q)
}
function listedSalary(j){
 const r=j.salaryRange
 return j.compensation?.compensationTierSummary|| (r&&r.currency&&r.min!=null?[r.currency,r.min,r.max?'– '+r.max:'',r.interval||''].filter(Boolean).join(' '):'')
}
function annualLpa(v){
 const r=v.salaryRange
 const money=Number(r?.min)
 const currency=fold(r?.currency).replace(/[^a-z]/g,'')
 const interval=fold(r?.interval)
 if(currency==='inr'&&money>0&&Number.isFinite(money)){
  if(['year','yearly','annual','annually','per year'].includes(interval))return money/100000
  if(['month','monthly','per month'].includes(interval))return money*12/100000
 }
 const text=String(v.compensation?.compensationTierSummary||v.salary||v.salaryRange?.summary||'')
 const lakh=text.match(/(?:₹|\binr\b|\brs\.?\s*)\s*([\d,]+(?:\.\d+)?)\s*(?:[-–—]|\bto\b)?\s*[\d,]*(?:\.\d+)?\s*(?:lpa|lakh(?:s)?\s*(?:per|\/)\s*(?:year|annum))/i)
 if(lakh)return Number(lakh[1].replaceAll(',',''))
 const annual=text.match(/(?:₹|\binr\b|\brs\.?\s*)\s*([\d,]+(?:\.\d+)?)\s*(?:[-–—]|\bto\b)?\s*[\d,]*(?:\.\d+)?\s*(?:per\s+year|annual(?:ly)?|yearly)/i)
 if(annual)return Number(annual[1].replaceAll(',',''))/100000
 const monthly=text.match(/(?:₹|\binr\b|\brs\.?\s*)\s*([\d,]+(?:\.\d+)?)\s*(?:[-–—]|\bto\b)?\s*[\d,]*(?:\.\d+)?\s*(?:per\s+month|monthly|\/\s*mo(?:nth)?\b)/i)
 if(monthly)return Number(monthly[1].replaceAll(',',''))*12/100000
 return ''
}
function graduationBatches(value){
 const text=String(value??'')
 const years=new Set()
 const add=(start,end)=>{
  const a=Number(start),b=Number(String(end).length===2?'20'+end:end)
  if(a<2000||a>2100||b<a||b-a>5)return
  for(let n=a;n<=b;n++)years.add(n)
 }
 if(/^\s*20\d{2}(?:\s*[,/–—-]\s*20\d{2})*\s*$/.test(text))for(const year of text.match(/20\d{2}/g)||[])add(year,year)
 for(const match of text.matchAll(/\b(20\d{2})\s*(?:-|–|—|to|\/)\s*(20\d{2}|\d{2})\s*(?:batch|class|graduates?|new grads?)\b/gi))add(match[1],match[2])
 for(const match of text.matchAll(/\b(batch|class|graduate(?:s|d|ing)?|graduation|year of passing)\b[^.\n]{0,35}?\b(20\d{2})(?:\s*(?:-|–|—|to|\/)\s*(20\d{2}|\d{2}))?/gi))add(match[2],match[3]||match[2])
 for(const match of text.matchAll(/\b(20\d{2})\s*(?:batch|class|graduates?|new grads?)\b/gi))add(match[1],match[1])
 return [...years].sort((a,b)=>a-b)
}
