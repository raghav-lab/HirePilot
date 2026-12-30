'use strict'
const $=s=>document.getElementById(s),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=k=>!k?'':'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(shapes[k]||[]).map(([tag,a])=>'<'+tag+' '+Object.entries(a).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'/>').join('')+'</svg>'
const btn=(a,t,k='',c='')=>'<button type="button" class="'+c+'" data-a="'+esc(a)+'">'+icon(k)+esc(t)+'</button>',tag=(t,c='')=>'<span class="tag '+c+'">'+esc(t)+'</span>',today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'})
const local=location.hostname==='127.0.0.1'&&location.port==='9031'
let slot='hirepilot-v1'
let db=empty(),key,salt,view=0,filter='',query='',sort='Match',timer,saveQueue=Promise.resolve(),pending,editId,revision=null
const pages=['Overview','Discover','Applications','Needs review','Contacts','Outreach','My profile','Settings','Automation'],ico=['LayoutDashboard','Compass','BriefcaseBusiness','CircleAlert','Users','Mail','UserRound','Settings','Zap']
const stages=['Saved','Review','Applied','Assessment','Interview','Offer','Rejected','Withdrawn','Archived']

function toast(t){clearTimeout(timer);$('toast').textContent=t;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,4300)}
function error(e){const el=$('err');if(el&&($('box').open||$('inline')))el.textContent=e.message;else toast(e.message)}
function hasVault(){try{return !!stored()}catch{return false}}
function persist(){
 if(!key)return
 const cur=key,ss=salt,snap=structuredClone(db)
 saveQueue=saveQueue.then(async()=>{const next=await seal(snap,cur,ss);if(stored()!==revision)throw Error('Another tab changed the vault. Reload before editing.');await saveCipher(next);syncError=false}).catch(e=>{syncError=true;alert('Changes not saved. '+e.message)})
}
function lock(){connected=null;saveQueue.then(()=>{if(!syncError)location.reload();else toast("Sync failed. Back up your changes before reloading.")})}
function modal(title,html,submit='',handler=null){
 const box=$('box');box.innerHTML='<div class=bar><h2>'+esc(title)+'</h2>'+btn('close','Close','X','bare mini')+'</div><form id=f class=stack autocomplete=off>'+html+'<div id=err class=error role=alert></div>'+(submit?'<button type=submit class=main>'+esc(submit)+'</button>':'')+'</form>'
 const form=box.querySelector('form')
 form.onsubmit=async e=>{e.preventDefault();const active=e.currentTarget;if(!handler)return;const b=active.querySelector('[type=submit]');b.disabled=true;try{await handler(Object.fromEntries(new FormData(active)),active)}catch(e){error(e)}finally{b.disabled=false}}
 if(!box.open)box.showModal();box.scrollTop=0
}
$('box').onclose=()=>{if(!$('box').open)$('box').innerHTML=''}
function closeBox(){$('box').close()}
function field(k,l,v='',t='text',extra=''){return '<label>'+esc(l)+(t==='area'?'<textarea name="'+k+'" '+extra+'>'+esc(v)+'</textarea>':Array.isArray(t)?'<select name="'+k+'" '+extra+'>'+options(t,v)+'</select>':'<input name="'+k+'" type="'+t+'" value="'+esc(v)+'" '+extra+'>')+'</label>'}
const options=(a,v)=>a.map(x=>'<option '+(x===v?'selected':'')+'>'+esc(x)+'</option>').join('')
function vault(restore=false){
 const old=hasVault()
 if(restore&&old)throw Error('Back up and remove the existing vault first.')
 modal(restore?'Restore a backup':old?'Unlock workspace':'Create private workspace',
 (!old&&!restore?field('name','Full name','','text','required maxlength=80')+field('email','Application email','','email','required')+'<small>Use 12 or more characters. Keep this passphrase safe. It cannot be reset.</small>':'')+(restore?field('file','Encrypted backup','','file','required'):'')+field('pw','Passphrase','','password','minlength=12 required placeholder="12 or more characters"')+(!old&&!restore?field('again','Repeat passphrase','','password','required'):'')+(!old&&!restore?btn('restore','Restore a backup','Download'):''),
 old?'Unlock':restore?'Restore':'Create account',async x=>{
 if(x.again!==undefined&&x.again!==x.pw)throw Error('Passphrases do not match')
 const current=stored(),obj=restore?JSON.parse(await x.file.text()):current?JSON.parse(current):null
 const ss=obj?.salt||crypto.getRandomValues(new Uint8Array(16)),k=await derive(x.pw,ss)
 let data;try{data=obj?await unseal(obj,k):empty();if(!data.profile||!Array.isArray(data.jobs)||!Array.isArray(data.contacts))throw Error()}catch{throw Error('Incorrect passphrase or damaged backup.')}
 if(current!==stored())throw Error('Please reload the page.')
 if(!obj){data.profile.name=x.name.trim();data.profile.email=x.email.trim();if(!data.profile.name)throw Error('Enter your name.')}
 if(!current||hosted&&!remote)await saveCipher(current||await seal(data,k,ss));else revision=current
 db=data;key=k;salt=ss;closeBox();go(data.configured||data.jobs.length?0:6)
 syncBatch();if(view===0)findMatches()
 })
}
const match=j=>evaluate(j,db.profile),score=j=>match(j).score??-1,needs=j=>j.status==='Review'||j.status==='Saved'&&match(j).check.length&&!match(j).hard.length
const eligible=j=>j.status==='Saved'&&!match(j).hard.length&&!needs(j)
const cash=j=>j.salary||(+j.pay?'₹'+Number(j.pay).toLocaleString('en-IN')+(j.type==='Internship'?'/mo':' LPA'):'Undisclosed')
function go(i,f=''){bucket='All';view=i;query='';filter=f;sort='Match';render();scrollTo(0,0)}
function render(){
 window.HireOverview?.dispose()
 let p=db.profile,a=db.jobs.filter(applied),r=db.jobs.filter(needs),m=db.jobs.filter(eligible),interviews=a.filter(j=>j.status==='Interview')
 $('root').innerHTML=shell(p,r)
 let h=$('content')
 if(view===0){
 h.innerHTML='<div id=overview></div>'
 refreshCards()
 }else if(view<=3){
 h.innerHTML=`<div class="bar" style="margin-bottom:16px"><div class=row>${btn('scan','Find jobs','Search','main')+btn('job','Add job','Plus')+btn('import','Import jobs','Upload')}${btn('feed','Job boards','RefreshCw')+btn('saved','Saved searches','Bookmark')}</div>${btn('export','Export CSV','Download','mini')}</div><div class=tools><input aria-label="Search" id=q placeholder="Search company, job or city" value="${esc(query)}"><select id=filter aria-label="Filter">${options(['All','Full-time','Internship','Pay listed','Eligible','Closed',...stages],filter)}</select><select id=sort aria-label="Sort">${options(['Match','Highest pay','Company','Applied date'],sort)}</select></div><div class=panel id=list></div>`
 $('q').oninput=e=>{query=e.target.value;list()};$('filter').onchange=e=>{filter=e.target.value;list()};$('sort').onchange=e=>{sort=e.target.value;list()};list()
 }else if(view<6)people()
 else if(view===6)profile()
 else if(view===8)automationHome()
 else settings()
}
function list(){
 let js=db.jobs.filter(j=>(view===1||view===2&&applied(j)||view===3&&needs(j))&&(!filter||filter==='All'||j.type===filter||j.status===filter||filter==='Pay listed'&&(+j.pay||j.salary)||filter==='Eligible'&&eligible(j)||filter==='Closed'&&['Rejected','Withdrawn'].includes(j.status))&&(bucket==='All'||j.applied===bucket)&&fold([j.company,j.role,j.location,j.desc].join(' ')).includes(fold(query)))
 js.sort((a,b)=>sort==='Highest pay'?Number(b.pay||0)*(b.type==='Internship'?.00012:1)-Number(a.pay||0)*(a.type==='Internship'?.00012:1):sort==='Company'?a.company.localeCompare(b.company):sort==='Applied date'?String(b.applied||'').localeCompare(a.applied||''):score(b)-score(a))
 $('list').innerHTML='<div class=bar><h2>'+js.length+' roles</h2>'+(bucket==='All'?'':btn('go:2',readable(bucket)+' · Clear date','X','mini'))+'<small>Open a role for fit, requirements and history</small></div>'+table(js)
}
function table(js,short=false){
 return js.length?'<div class=scroll><table><thead><tr><th>Company & role</th><th>Location</th><th>Pay</th><th>Type</th><th>Fit</th><th>Status</th>'+(short?'':'<th>Applied</th>')+'</tr></thead><tbody>'+js.map(j=>{
 let m=match(j),s=needs(j)?'Review':j.status==='Saved'&&m.hard.length?'Filtered':j.status
 return `<tr><td><button data-a="job:${esc(j.id)}" class="bare row">${mark(j.company)}<span>${esc(j.company)}<small>${esc(j.role)}</small></span></button></td><td>${esc(j.location||'—')}</td><td>${esc(cash(j))}</td><td>${esc(j.type)}</td><td><span class="fit ${m.score<75?'reviewfit':''}"><i style="--fit:${m.score||0}%"></i>${m.score==null?'Unscored':m.score+'%'}</span></td><td>${tag(s,s==='Review'?'amber':['Saved','Filtered','Archived','Rejected'].includes(s)?'gray':'')}</td>${short?'':'<td>'+esc(j.applied||'—')+'</td>'}</tr>`
 }).join('')+'</tbody></table></div>':'<div class=empty><h3>No matching roles</h3><p>Add a job or change your filters.</p>'+btn('job','Add a role','Plus')+'</div>'
}
function finish(){persist();closeBox();render();toast(key?'Workspace updated':'Demo updated for this session')}
function job(id){
 let j=db.jobs.find(j=>j.id===id)||{type:'Full-time',status:'Saved'},m=match(j)
 const emailEvidence=(db.mailSuggestions||[]).filter(item=>item.jobId===id).slice(0,10).map(item=>'<div class=notice><b>'+esc(item.signal)+'</b><br>'+esc(new Date(item.date).toLocaleString())+' · '+esc(item.from)+'<br>'+esc(item.subject)+'<small>Header only. Verify the full email before changing this stage.</small><div class="row wrap"><a class="btn mini" href="https://mail.google.com/mail/u/0/#all/'+encodeURIComponent(item.threadId||item.messageId)+'" target="_blank" rel="noopener noreferrer">Open Gmail ↗</a></div></div>').join('')
 const f=(k,l,t,more)=>field(k,l,j[k],t,more)
 modal(j.company||'New job',attemptPanel(j)+emailEvidence+(id?'<div class=notice>'+esc([m.score==null?'Insufficient skill evidence':m.score+'% fit',...m.hard,...m.check].join(' · '))+'<br>Matched skills: '+esc(m.hit.join(', ')||'—')+'<br>Check skills: '+esc(m.gap.join(', ')||'—')+'</div><div class="row wrap">'+(urlok(j.url)?'<a class="btn main" href="'+esc(j.url)+'" target="_blank" rel="noopener noreferrer">Open application ↗</a>':'')+btn('recruiters:'+id,'Find recruiters','Mail')+btn('tailor:'+id,'Application studio','Sparkles')+btn('del:'+id,'Remove','Trash2','danger mini')+'</div>':'')+
 '<div class=grid>'+f('company','Company','text','required')+f('role','Role','text','required')+f('location','Location and work mode')+f('type','Type',['Full-time','Internship'])+f('pay','Minimum pay · LPA or ₹/month for interns','number','min=0 step=any')+f('salary','Displayed range (optional)')+f('proof','Pay evidence / source')+f('url','Official link (HTTPS)','url')+f('exp','Minimum years','number','min=0 step=any')+f('batch','Required graduation year','number')+f('start','Required start','date')+f('deadline','Application deadline','date')+f('follow','Follow-up date','date')+f('source','Source')+f('ref','Job ID')+f('status','Stage',stages)+f('applied','Applied on','date','max="'+today()+'"')+f('resume','Resume version')+'</div>'+f('notes','Reason, next step or confirmation reference','area')+f('desc','Job description','area')+'<small>Save a submission only after employer confirmation. Saving here never sends an application.</small>'+(j.history?.length?'<details><summary>Stage history</summary>'+j.history.map(x=>'<p>'+esc(x)+'</p>').join('')+'</details>':''),'Save job',x=>{
 if(j.attempt&&[x.company,x.role,x.url].some((v,i)=>v!==[j.company,j.role,j.url][i]))throw Error('Keep the original employer, role and URL for tracked attempts.')
 if(j.attempt&&j.attempt.state!=='confirmed'&&!['Review','Archived'].includes(x.status))throw Error('Use Record receipt after employer confirmation.')
 if(!x.company.trim()||!x.role.trim()||x.url&&!urlok(x.url))throw Error('Check company, role and HTTPS link.')
 if(['Applied','Assessment','Interview','Offer','Rejected','Withdrawn'].includes(x.status)){if(!x.applied||!x.notes.trim())throw Error('Enter the submission date and confirmation or evidence.')}else x.applied=''
 if(db.jobs.some(o=>o.id!==id&&unique(x,o)))throw Error('This role is already tracked.')
 if(!id){j.id=jid();db.jobs.unshift(j)}
 if(!id||x.status!==j.status)(j.history??=[]).push(today()+' · '+x.status)
 Object.assign(j,x);finish()
 })
}
function profile(){
 let p=db.profile
 $('content').innerHTML='<div class=stack><div class="panel pad stack"><div class=bar><h2>Resume & preferences</h2>'+btn('extractResume','Extract resume','CloudUpload','main')+'</div><p>Review every field before saving. You can optionally remember a PDF on this browser.</p><form id=profile class=stack><div class=grid>'+[['name','Full name'],['email','Application email','email'],['phone','Phone'],['college','College'],['year','Graduation year','number'],['years','Years of experience','number'],['start','Full-time availability','date'],['intern','Internship availability','date'],['ctc','Preferred CTC in LPA','number'],['stipend','Monthly stipend must exceed ₹','number'],['github','GitHub URL','url'],['linkedin','LinkedIn URL','url']].map(([k,l,t])=>field(k,l,p[k],t,t==='number'?'min=0 step=any':'')).join('')+'</div>'+field('roles','Target roles · comma separated',p.roles)+field('locations','Locations · comma separated',p.locations)+field('skills','Verified skills · comma separated',p.skills,'area')+field('intro','One truthful project achievement for emails',p.intro)+educationForm(p)+'<div class=row><button class=main>Save & find jobs</button>'+btn('extension','Autofill setup','CodeXml')+'</div></form></div></div>'
 if(!key){
  $('profile').querySelectorAll('input,textarea,button').forEach(el=>el.disabled=true)
  $('profile').before(Object.assign(document.createElement('p'),{textContent:'This is a sample profile. Start a private workspace to enter your own details.'}))
  $('profile').insertAdjacentHTML('beforebegin',btn('vault',hasVault()?'Unlock workspace':'Start private','Lock','main'))
 }
 $('profile').onsubmit=e=>{e.preventDefault();if(!key)return vault();db.profile={...db.profile,...Object.fromEntries(new FormData(e.target))};db.configured=true;persist();go(0);findMatches()}
}
async function api(path,options){
 const r=await fetch('/api/'+path,{method:'POST',headers:{'X-HirePilot':'1'},...options})
 if(!r.ok)throw Error('Local service could not process the request. Check the file or board name.')
 return r.json()
}
function resume(){
 if(!key)return vault()
 modal('Read your resume',field('file','PDF, DOCX or TXT','','file','accept="'+'.pdf,.docx,.txt'+'"')+field('text','Resume text','','area')+'<p>Documents are read on this device. Data appears in your profile form for review before saving.</p>','Extract details',async (x,form)=>{
 let t=x.text
 if(x.file.size){if(x.file.size>5000000)throw Error('File exceeds 5 MB')
 try{t=await readResume(x.file)}catch(e){if(local)t=(await api('resume',{body:x.file})).text;else throw Error('Could not extract text. Try an unencrypted file or paste the text instead.')}}
 if(!t.trim())throw Error('No readable text. Try copying the text manually.')
 const original=x.file
 const found=parseProfile(t),profile=$('profile')
 if(!profile||!$('box').open||$('f')!==form)return
 const labels={name:'Full name',email:'Application email',phone:'Phone',college:'College',year:'Graduation year',github:'GitHub URL',linkedin:'LinkedIn URL',skills:'Skills to verify',...extraProfile}
 const keys=Object.keys(found).filter(k=>found[k]&&profile.elements.namedItem(k))
 if(!keys.length)throw Error('No matching fields found. Paste the text from your resume, including your contact details.')
 const emails=[...new Set(t.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/ig)||[])]
 if(emails.includes(profile.elements.email.value))found.email=profile.elements.email.value
 const rows=keys.map(k=>{
  const existing=profile.elements.namedItem(k).value
  const changed=existing&&existing!==found[k]
  const choose=changed||['cgpa','specialization','skills','projects','achievements'].includes(k)
  return '<div class="resumeRow"><label><input type=checkbox name="use_'+k+'" '+(choose?'':'checked')+'> '+esc(labels[k])+'</label>'+
  (changed?'<small>Current value · '+esc(existing)+'</small>':'')+
  (k==='email'&&emails.length>1?'<select aria-label="Email to import" name=email>'+options(emails,found.email)+'</select>':'<div class="resumeValue">'+esc(found[k])+'</div>')+'</div>'
 }).join('')
 const missing=Object.keys(found).filter(k=>!found[k]).map(k=>labels[k])
 modal('Review '+keys.length+' detected fields','<p>Tick the values you want to copy. Unticked fields keep their current values. Verify skills, grades and degree against your records.</p>'+rows+
 (missing.length?'<p>Not detected · '+esc(missing.join(', '))+'</p>':'')+
 (original?.size&&original.size<=3000000&&/\.pdf$/i.test(original.name)?'<label class="rememberCV"><input type=checkbox name=rememberPDF> Remember this PDF encrypted on this browser for future batches</label>':'')+
 '<p>Set availability, salary, preferred roles and locations manually.</p>','Use selected fields',async x=>{
  const selected=keys.filter(k=>x['use_'+k])
  if(!selected.length)throw Error('Select at least one field to copy.')
  if(x.rememberPDF)await resumeStore('put',await encodePDF(original))
  for(const k of selected)profile.elements.namedItem(k).value=k==='email'&&x.email?x.email:found[k]
  if(selected.some(k=>k in extraProfile))profile.querySelector('details').open=true
  closeBox();profile.scrollIntoView?.({block:'start'});toast(selected.length+' fields copied. Review and click Save & find jobs.')
 })
 })
}
function importData(kind){
 if(!key)return vault()
 modal(kind==='contacts'?'Import recruiter list':'Import job tracker','<p>'+(kind==='contacts'?'Include Company, Email, Name and Source. Only import contacts you have permission to use.':'Include Company, Role, Location, Salary, URL, Status and Description. Rolebook and common tracker columns are recognized.')+'</p>'+field('file','CSV or XLSX','','file','required accept="'+'.csv,.xlsx'+'"')+btn('template:'+kind,'Get CSV template','Download'),'Preview records',async x=>{
 if(x.file.size>5000000)throw Error('Maximum 5 MB')
 let rows=/\.csv$/i.test(x.file.name)?csv(await x.file.text()):await officeFile(await x.file.arrayBuffer(),true)
 let {result,skipped}=records(rows,kind,db)
 if(!result.length)throw Error('No usable new records. Check headers, duplicates and addresses.')
 modal('Check import','<p>'+result.length+' new records · '+skipped+' duplicate or invalid rows skipped.</p>'+result.slice(0,5).map(j=>'<div>'+esc(j.company)+' · '+esc(j.role||j.email)+'</div>').join('')+'<p>Imported email addresses have not been verified for delivery. Nothing will be sent.</p>','Import '+result.length+' records',()=>{db[kind].push(...result);finish()})
 })
}
function feed(preset={}){
 modal('Find job openings','<p>Enter the public board identifier from a company’s careers page. For example, use <b>ion</b> from jobs.lever.co/ion. Only this identifier goes to the provider.</p>'+field('provider','Platform',preset.provider||'lever',['lever','greenhouse','ashby'])+field('slug','Company board',preset.slug,'text','required pattern="[a-zA-Z0-9_\\-]{1,90}" placeholder="ion"')+field('where','Location contains (optional)',preset.where,'text','placeholder="India"')+field('title','Title contains (optional)',preset.title,'text','placeholder="Developer"')+(key?btn('pin','Save this search','Bookmark'):'')+'<small>Results need verification. Public job feeds do not grant permission to submit applications. Web edition depends on provider browser access.</small>','Find jobs',async x=>{
 return loadBoard(x,false)
 })
}
async function loadBoard(x,background){
 const urls={lever:'https://api.lever.co/v0/postings/'+x.slug+'?mode=json',greenhouse:'https://boards-api.greenhouse.io/v1/boards/'+x.slug+'/jobs?content=true',ashby:'https://api.ashbyhq.com/posting-api/job-board/'+x.slug+'?includeCompensation=true'}
 let raw
 try{
 if(local||location.protocol==='https:'){
  try{raw=await api('jobs',{body:JSON.stringify({slug:x.slug,provider:x.provider}),signal:AbortSignal.timeout(18000)})}catch(e){if(local)throw e}
 }
 if(!raw){let res=await fetch(urls[x.provider],{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error();raw=await res.json()}}
 catch{throw Error('Board unavailable. Check the ID or use the local edition if browser access is restricted.')}
 let jobs=[]
 for(const v of (Array.isArray(raw)?raw:raw.jobs||[])){
 const url=v.applyUrl||v.absolute_url||v.jobUrl||v.hostedUrl,role=v.text||v.title,location=v.categories?.location||v.location?.name||v.location||'Unspecified'
 if(!role||/part[ -]?time|contract|temporary|freelance/i.test([role,v.categories?.commitment,v.employmentType].join(' '))||!urlok(url)||!locationMatches(location,x.where)||!fold(role).includes(fold(x.title)))continue
 const desc=String(v.descriptionPlain||v.descriptionText||v.content||'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').slice(0,5000)
 let j={company:x.slug,commitment:v.categories?.commitment||v.employmentType||'',id:jid(),ref:String(v.id||''),role,location:String(location),url,desc,type:/\bintern(?:ship)?s?\b/i.test(role+' '+(v.categories?.commitment||v.employmentType||''))?'Internship':'Full-time',salary:listedSalary(v),pay:annualLpa(v),batch:graduationBatches(role+' '+desc).join(','),source:x.provider,status:'Saved',notes:'Verify employment type, eligibility, pay and application dates.'}
 if((background||!db.jobs.some(o=>unique(j,o)))&&!jobs.some(o=>unique(j,o)))jobs.push(j)
 }
 jobs.sort((a,b)=>score(b)-score(a))
 if(background)return jobs
 if(!jobs.length)throw Error('No new matching jobs. Try a broader filter.')
 modal('Choose jobs to save','<p>Top '+Math.min(40,jobs.length)+' of '+jobs.length+' new roles. Check each listing before applying.</p>'+jobs.slice(0,40).map((j,i)=>'<label class=row><input type=checkbox style="width:auto" name="'+i+'">'+esc(j.role+' · '+j.location)+'</label>').join(''),'Save selected',v=>{if(!Object.keys(v).length)throw Error('Select a role.');db.jobs.push(...Object.keys(v).map(i=>jobs[i]));finish()})
}
function saved(){
 if(!key)return vault()
 modal('Saved searches','<p>Refresh imports up to 30 new roles per search. Specify location and title to narrow results. Automatic refresh runs hourly while this workspace is open and unlocked.</p>'+db.feeds.map((x,i)=>'<div class=bar>'+btn('fetch:'+i,[x.slug,x.provider,x.where,x.title].filter(Boolean).join(' · '),'Search')+btn('unpin:'+i,'Remove','Trash2','mini')+'</div>').join('')+'<div class="row wrap">'+btn('feed','New search','Plus')+(db.feeds.length?btn('refresh','Refresh all','RefreshCw','main')+btn('auto',db.auto?'Pause hourly checks':'Enable hourly checks','Clock3'):'')+'</div><p>'+esc(db.last||'No refresh yet.')+'</p>')
}
let busy=false
async function refresh(manual){
 if(busy||!key)return
 busy=true
 let count=0,fail=[]
 try{
 for(const f of db.feeds.slice()){
  if(!manual&&!db.auto)break
  try{const js=await loadBoard(f,true)
  for(const j of js.slice(0,30)){if(!db.jobs.some(x=>unique(j,x))){db.jobs.push(j);count++}}
  }catch{fail.push(f.slug)}
 }
 db.last=new Date().toLocaleString()+' · '+count+' new jobs'+(fail.length?' · failed: '+fail.join(', '):'')
 persist()
 if(manual){render();saved()}else{if(!$('box').open&&view===0)render();toast(db.last)}
 }finally{busy=false}
}
setInterval(()=>{if(key&&db.auto)refresh(false)},3600000)

function download(name,content){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function settings(){
 $('content').innerHTML='<div class=stack><div class="panel pad stack"><h2>Privacy and storage</h2><p>'+ (key?'Your workspace is encrypted before storage. Back up your data regularly. The full backup stays encrypted until opened with your passphrase.':'Demo changes are temporary. Create a vault to use real information.')+'</p><div class="row wrap">'+(key?btn('backup','Encrypted backup','Download')+(googleCloud?btn('logout','Sign out of Google session','Lock'):'')+(hosted?btn('eraseCloud','Delete cloud workspace','Trash2','danger'):btn('erase','Delete vault','Trash2','danger')):btn('vault','Private workspace','Lock'))+'</div></div><div class="panel pad stack"><h2>Matching rules</h2><p>Skills found in the posting contribute up to 50 points, job title 25, location 15, and known salary 10. Missing categories add no points. A score requires a skill list and recognizable skills in the description. Scores estimate keyword overlap, not selection odds. Review experience, batch and joining constraints separately.</p><p>Internships require verified monthly pay above ₹30,000 or your higher floor. A salary range alone is insufficient.</p></div><div class="panel pad stack"><h2>Application assistant</h2><p>Use the included Chrome extension to preview verified fields. Auto-apply can submit simple forms after your approval. Logins, uploads and verification require review.</p>'+btn('extension','Set up autofill','CodeXml')+'</div></div>'
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-a]');if(!b)return
 let [a,id]=b.dataset.a.split(':')
 try{
 if(a==='reload')return location.reload()
 if(!ready)return
 if(a==='autoapply')return await autoApply(id)
 if(a==='discover')return findMatches()
 
 if(a==='startjob'||a==='pick'||a==='launch'||a==='inspect'||a==='dismiss')return handleCard(a,id)
 if(a==='resumeStep')return resumeStep(id)
 if(a==='receipt')return recordReceipt(id)
 if(a==='stage')go(2,id)
 if(a==='day'){go(2);bucket=id;list()}
 if(a==='search')lookup()
 if(a==='reminders')reminders()
 if(a==='scan')scanBoards()
 if(a==='menu')$('side').classList.toggle('show')
 if(a==='close'){closeBox();if(!key)location.reload()}
 if(a==='go')go(+id===10?1:+id===9?2:+id,+id===9?'Interview':+id===10?'Eligible':'')
 if(a==='logout'){
 await saveQueue
 if(syncError)throw Error('Back up your changes before signing out.')
 const r=await fetch('/auth/logout',{method:'POST',headers:{'X-HirePilot':'1'}})
 if(!r.ok)throw Error('Unable to sign out. Lock the workspace.')
 location.reload()
 }
 if(a==='lock')lock()
 if(a==='vault'||a==='restore')vault(a==='restore')
 if(a==='job'){
 const row=db.jobs.find(x=>x.id===id)
 if(row?.attempt?.state==='queued')return toast('Pause or cancel waiting work from Automation before editing.')
 job(id)
 }
 if(a==='extractResume')return resume()
 if(a==='feed')feed()
 if(a==='saved')saved()
 if(a==='pin'&&key){
  if(!$('f').reportValidity())return
  const x=Object.fromEntries(new FormData($('f')))
  if(db.feeds.length>=10)throw Error('Limit of ten saved boards.')
  if(!db.feeds.some(f=>JSON.stringify(f)===JSON.stringify(x)))db.feeds.push(x)
  persist();saved()
 }
 if(a==='refresh')await refresh(true)
 if(a==='auto'){db.auto=!db.auto;persist();saved()}
 if(a==='unpin'){db.feeds.splice(+id,1);persist();saved()}
 if(a==='fetch')feed(db.feeds[+id])
 if(a==='contacts')importPeople()
 if(a==='import')importData('jobs')
 if(a==='recruiters'){
 const j=db.jobs.find(o=>o.id===id)
 closeBox();go(4);$('cq').value=j.company;$('cq').oninput()
 }
 if(a==='person')person(id)
 if(a==='draft')draft(id)
 if(a==='google')gmailSetup()
 if(a==='compose'||a==='sendone')await deliver(id,a==='sendone')
 if(a==='del'&&db.jobs.find(j=>j.id===id)?.attempt)throw Error('Archive this application to keep its submission history.')
 if(a==='del'&&confirm('Remove this job?')){db.jobs=db.jobs.filter(j=>j.id!==id);finish()}
 if(a==='backup'){await saveQueue;download('hirepilot-backup.json',await seal(db,key,salt))}
 if(!hosted&&a==='erase'&&prompt('This deletes the local workspace permanently. Type DELETE to confirm.')==='DELETE'){await saveQueue;if(window.indexedDB)await resumeStore('delete');localStorage.removeItem(slot);location.reload()}
 if(hosted&&a==='eraseCloud'&&prompt('This permanently deletes your encrypted cloud workspace and signs you out if this account uses Google sign-in. Type DELETE to confirm.')==='DELETE'){
  await saveQueue
  if(syncError)throw Error('Changes are not saved. Download an encrypted backup before trying again.')
  const response=await fetch('/api/account',{method:'DELETE',headers:{'X-HirePilot':'1','Content-Type':'application/json'},body:JSON.stringify({confirm:true,phrase:'DELETE'}),cache:'no-store'})
  if(!response.ok)throw Error('Cloud deletion did not complete. Your workspace was not cleared in this browser.')
  location.reload()
 }
 if(a==='template')download(id+'.csv',id==='jobs'?'Company,Role,Location,Job Type,Min Pay,Salary,Description,URL,Status,Applied Date,Notes,Source,Proof,Batch,Experience,Start':'Company,Name,Email,Source,Notes')
 if(a==='export'&&confirm('Download a plain-text CSV? Store it privately.')){
 const keys=['company','role','location','type','pay','salary','desc','url','status','applied','notes','source','proof','batch','exp','start','ref']
 download('jobs.csv',toCSV([keys.map(k=>k==='pay'?'minpay':k),...db.jobs.map(j=>keys.map(k=>j[k]))]))}
 if(a==='tailor')openStudio(db.jobs.find(j=>j.id===id))
 if(a==='extension')modal('Auto-apply for Chrome','<p>Load the extension folder in Chrome via Manage extensions → Developer mode → Load unpacked. Open My profile here and click the extension to choose a pairing duration. On a supported application, choose the fields and enable Auto-apply only if the employer permits automation. For a compatible native upload, select a PDF in the role dialog. If verification, consent or custom questions appear, finish manually. If no reference was detected, record the employer receipt under Needs review.</p>')
 }catch(e){error(e)}
})
function pairProfile(){const p=db.profile;return Object.fromEntries(['name','email','phone','college','year','years','github','linkedin',...Object.keys(extraProfile)].map(k=>[k,p[k]??'']))}
let pairGrant=null
document.addEventListener('hirepilot-copy',event=>{
 if(!key||(view!==6&&view!==8))return
 const approved=view===8&&event.detail===120&&pairGrant?.until>Date.now()&&pairGrant.data===JSON.stringify(pairProfile())
 pairGrant=null
 if(!approved&&!confirm('Share saved contact, education, location, experience, links and reusable application answers with the extension for '+(event.detail===120?'2 hours':'15 minutes')+'? Pair only verified information.'))return
 if(view===8)showBatchNotice('Profile shared. Verify “Paired” in the Chrome extension before running Autopilot.')
 document.documentElement.dataset.hp=JSON.stringify(pairProfile())
})
let last=Date.now()
for(const event of ['keydown','pointerdown'])document.addEventListener(event,()=>last=Date.now())
setInterval(()=>{if(key&&Date.now()-last>900000)lock()},15000)
boot()
