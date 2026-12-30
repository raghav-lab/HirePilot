'use strict'
// The existing browser extension accepts one explicitly confirmed batch at a time.
function pilotPlan(rows,profile,rules,spent=0){
 const withheld=[],chosen=[],seen=new Set(),capacity=Math.max(0,Math.min(100,rules.limit)-spent)
 const ranked=rows.map(job=>({job,fit:evaluate(job,profile)})).sort((a,b)=>b.fit.score-a.fit.score||b.fit.hit.length-a.fit.hit.length||a.job.company.localeCompare(b.job.company))
 for(const {job:j,fit} of ranked){
  const org=employer(j.company)
  const url=new URL(j.url)
  const source=sources.find(({provider,slug,company})=>company===j.company&&slug===url.pathname.split('/')[1]&&provider===j.source)
  const path={'jobs.lever.co':/^\/[\w.-]+\/[\w-]+(\/apply)?\/?$/,'job-boards.greenhouse.io':/^\/[\w.-]+\/jobs\/\d+\/?$/,'jobs.ashbyhq.com':/^\/[\w.-]+\/[\w-]+(\/application)?\/?$/}
  const experience=[...j.desc.matchAll(/\b(\d{1,2})(?:\s*(?:-|–|to)\s*\d+)?\+?\s*(?:years?|yrs?)\b[^.\n]{0,45}\bexperience/gi)]
  let why=jobGate(j,profile)
  if(!why&&(!source||url.hostname!==({lever:'jobs.lever.co',greenhouse:'job-boards.greenhouse.io',ashby:'jobs.ashbyhq.com'})[j.source]||url.port||!path[url.hostname]?.test(url.pathname)))why='Check employer link'
  if(!why&&/\b(contractor|part[ -]?time|temporary|internship|freelance|fixed.term)\b/i.test(j.role+' '+(j.commitment||'')))why='Employment type needs review'
  if(!why&&j.type!=='Full-time')why='Full-time roles only'
  if(!why&&rules.exclude.includes(org))why='Excluded employer'
  if(!why&&+profile.years<2&&/\b(intermediate|mid[- ]level|ii|senior|lead|manager|architect|staff|principal)\b/i.test(j.role))why='Review seniority'
  if(!why&&experience.some(m=>Number(m[1])>Number(profile.years)))why='Experience requirement'
  if(!why&&/\b(must (?:already )?(?:reside|live|be (?:based|located)|have the right to work)|security clearance|citizens only|immediate joiners? only)\b/i.test(j.desc))why='Check location, start date or authorization'
  if(!why&&!(+j.pay>0)&&!rules.unknown)why='Salary unverified'
  if(!why&&(fit.score==null||fit.score<rules.min))why='Below match threshold'
  if(!why&&rules.one&&seen.has(org))why='Another role selected at this company'
  if(!why&&chosen.length>=capacity)why='Daily limit'
  if(why)withheld.push({job:j,why})
  else {chosen.push(j);seen.add(org)}
 }
 return {chosen,withheld,capacity}
}
function pilotRules(){
 return {min:+$('pilotScore').value,limit:+$('batchForm').elements.limit.value,one:$('pilotOne').checked,unknown:$('pilotUnknown').checked,exclude:parts($('pilotExclude').value).map(employer)}
}
function pilotPanel(){
 const p=db.pilot||{}
 return '<section class="pilotTools"><div class="bar wrap"><h2>Autopilot</h2>'+tag('Full-time · '+esc(db.profile.ctc||0)+' LPA target')+'</div><p>Run a fresh search and approve the best matches in one Chrome prompt, or preview the selection first. Verify employment type and eligibility on each posting.</p><div class=grid><label>Minimum match<select id=pilotScore>'+[40,50,60,70,80,90].map(n=>'<option '+(n===(p.min||60)?'selected':'')+' value="'+n+'">'+n+' / 100</option>').join('')+'</select></label><label>Skip companies<input id=pilotExclude placeholder="Comma-separated names" maxlength=600 value="'+esc((p.exclude||[]).join(', '))+'"></label></div><div class="row wrap"><label><input type=checkbox id=pilotOne '+(p.one===false?'':'checked')+'> One role per company</label><label><input type=checkbox id=pilotUnknown '+(p.unknown?'checked':'')+'> Include undisclosed pay</label></div><div class="row wrap">'+btn('startPilot','Run Autopilot','Sparkles','main')+btn('planBatch','Preview matches','Search')+btn('clearBatch','Clear selection','X')+'</div><div role=status id=pilotResult></div></section>'
}
function pilotPreview(){
 const f=$('batchForm')
 if(!f||checking)return
 const rules=pilotRules()
 if(!f.elements.limit.reportValidity())return
 const {chosen,withheld,capacity}=pilotPlan(candidates(),db.profile,rules,batchStatus.used)
 const ids=new Set(chosen.map(j=>j.id))
 for(const input of f.querySelectorAll('[name=choice]'))input.checked=ids.has(input.value)
 db.pilot=rules;db.queueLimit=rules.limit;persist()
 const held=withheld.map(({job,why})=>'<p>'+esc(job.company+' · '+job.role+' — '+why)+'</p>').join('')
 $('pilotResult').innerHTML='<strong>'+chosen.length+' selected · '+capacity+' daily slots remaining</strong>'+
  (held?'<details><summary>'+withheld.length+' skipped by your rules</summary>'+held+'</details>':'')+
  (!chosen.length?'<p>Check the search results and rules below. No applications sent.</p>':'')
 pilotCount()
 return chosen.length
}
function pilotCount(){
 const el=$('pilotCount')
 if(!el)return
 const count=$('batchForm').querySelectorAll('[name=choice]:checked').length
 const pdf=$('batchCV').files[0]
 el.textContent=count+' selected · '+(pdf?pdf.name:'No resume attached')
 const b=$('reviewBatch')
 b.disabled=checking||!count
 b.textContent='Review '+count+' application'+(count===1?'':'s')
}
function pilotReset(){
 if(!$('batchForm'))return
 for(const i of $('batchForm').querySelectorAll('[name=choice]'))i.checked=false
 $('pilotResult').textContent=''
 pilotCount()
}
// The PDF is stored separately from the synced profile and never included in backups.
function resumeStore(action,value){
 const id='resume-'+Array.from(salt).join('-')
 return new Promise((ok,no)=>{
 const req=indexedDB.open('hirepilot-documents',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('files')
 req.onerror=()=>no(Error('Browser storage unavailable.'))
 req.onsuccess=()=>{
  const conn=req.result,tx=conn.transaction('files',action==='get'?'readonly':'readwrite'),store=tx.objectStore('files')
  const op=action==='put'?store.put(value,id):action==='delete'?store.delete(id):store.get(id)
  tx.oncomplete=()=>{conn.close();ok(op.result)}
  tx.onabort=()=>{conn.close();no(Error('Cannot access the saved PDF. Check browser storage.'))}
 }
 })
}
async function encodePDF(file,k=key){
 if(!file||!file.size||file.size>3000000||!file.name.toLowerCase().endsWith('.pdf'))throw Error('Choose a PDF up to 3 MB.')
 const data=await file.arrayBuffer()
 if(new TextDecoder().decode(data.slice(0,4))!=='%PDF')throw Error('Invalid PDF. Choose another file.')
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const blob=new Blob([JSON.stringify(file.name)+'\n',data])
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('HirePilot:resume:1')},k,await blob.arrayBuffer())
 return {iv,cipher}
}
async function decodePDF(record,k=key){
 const raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:encoder.encode('HirePilot:resume:1')},k,record.cipher))
 const n=raw.indexOf(10),name=JSON.parse(new TextDecoder().decode(raw.slice(0,n)))
 return new File([raw.slice(n+1)],name,{type:'application/pdf'})
}
async function restorePDF(){
 const input=$('batchCV'),info=$('cvStatus')
 if(!input||!window.indexedDB)return
 try{
  const record=await resumeStore('get')
  if(!record)return
  const file=await decodePDF(record)
  if(input!==$('batchCV')||input.files.length||input.dataset.changed)return
  const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files
  info.textContent='Using your encrypted PDF on this browser.'
  pilotCount()
 }catch{info.textContent='Select the PDF again. The browser could not restore it.'}
}
function bindPilot(){
 const form=$('batchForm')
 form.addEventListener('change',e=>{
  if(e.target.id==='batchCV'){e.target.dataset.changed='yes';$('cvStatus').textContent=''}
  if(e.target.closest('.pilotTools')||e.target.name==='limit')pilotReset()
  else pilotCount()
 })
 form.addEventListener('click',async e=>{
  const action=e.target.closest('[data-a]')?.dataset.a
  if(!key)return
  try{
   if(action==='startPilot'){
    if(form.dataset.busy||checking||form.dataset.scanning)return
    if(!form.elements.limit.reportValidity())return
    if(!$('batchCV').files.length)throw Error('Attach your resume PDF first, or use Preview matches to explore.')
    if(document.documentElement.dataset.hpInstalled!=='0.8')throw Error('Enable the HirePilot extension before running Autopilot.')
    if(syncError||syncBusy)throw Error('Wait for Chrome sync and workspace saves to finish, then retry.')
    if(batchStatus.items.some(x=>x.state==='queued'))throw Error('Finish the active queue first.')
    form.dataset.scanning='yes'
    const rules=JSON.stringify(pilotRules()),file=$('batchCV').files[0]
    try{
     await findMatches()
     if(form!==$('batchForm')||!key||syncError||$('box').open)return
     if(rules!==JSON.stringify(pilotRules())||file!==$('batchCV').files[0])throw Error('Settings changed. Review and run again.')
     if(pilotPreview())form.requestSubmit($('reviewBatch'))
    }finally{delete form.dataset.scanning}
   }
   if(action==='planBatch'){
    if(!seenAt&&!checking)await findMatches()
    if(form===$('batchForm'))pilotPreview()
   }
   if(action==='clearBatch')pilotReset()
   if(action==='savePDF'){
    await resumeStore('put',await encodePDF($('batchCV').files[0]))
    $('cvStatus').textContent='Encrypted PDF saved for future batches on this browser.'
   }
   if(action==='forgetPDF'){
    await resumeStore('delete');$('batchCV').value='';$('batchCV').dataset.changed='yes'
    $('cvStatus').textContent='Local copy removed. Existing approved batches are unchanged.';pilotCount()
   }
  }catch(err){toast(err.message)}
 })
 restorePDF()
}
