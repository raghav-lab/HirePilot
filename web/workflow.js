'use strict'
const extraProfile={
 classX:'Class X passing year',classXII:'Class XII passing year',specialization:'Degree specialization',
 cgpaX:'Class X CGPA / 10',cgpaXII:'Class XII CGPA / 10',cgpa:'Degree CGPA / 10',
 homeCity:'Hometown city',homeState:'Hometown state',city:'Current city',region:'Current state',
 currentLocation:'Current location',company:'Current employer',projects:'Project details',achievements:'Achievements',automation:'An example of automation you implemented'
}
function educationForm(p){
 const controls=Object.entries(extraProfile).map(([k,label])=>{
 const year=k.startsWith('class'),grade=k.startsWith('cgpa')
 return field(k,label,p[k]??'',year||grade?'number':['projects','achievements','automation'].includes(k)?'area':'text',grade?'min=0 max=10 step=0.01':year?'min=1950 max=2100 step=1':'maxlength=2400')
 })
 return '<details class="education"><summary>Academic details & reusable answers</summary><p>Use only official values. Leave grades blank if your marksheet uses percentages. No conversion is assumed. Only save text appropriate for reuse across employers.</p><div class=grid>'+controls.join('')+'</div></details>'
}
function attemptPanel(j){
 const a=j.attempt
 if(!a)return ''
 return '<div class="notice stack"><strong>'+esc(a.state.toUpperCase())+'</strong>'+esc(a.reason)+
 (a.fields?.length?'<small>Filled · '+esc(a.fields.map(f=>f.label).join(', '))+'</small>':'')+
 (a.issues?.length?'<ul>'+a.issues.map(i=>'<li>'+esc(i)+'</li>').join('')+'</ul>':'')+
 (a.step?'<small>Step '+Number(a.step)+'</small>':'')+
 (a.state==='paused'&&a.resume?(a.until>Date.now()?btn('resumeStep:'+j.id,'Resume next step','ArrowRight','main'):'<small>Session expired. Finish on the employer page.</small>'):'')+
 (a.state==='confirmed'?'<small>'+ (a.method==='page'?'Detected on employer page':'Recorded by you')+' · '+esc(j.receipt)+'</small>':btn('receipt:'+j.id,'Record receipt','CalendarCheck','main'))+'</div>'
}
function confirmJob(j,receipt,date,method='user'){
 if(!receipt.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today()||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('Provide a valid date and employer confirmation.')
 j.receipt=receipt.trim();j.applied=date;j.status='Applied'
 j.notes=[j.notes,'Employer confirmation · '+j.receipt].filter(Boolean).join('\n')
 j.attempt={...j.attempt,state:'confirmed',method,reason:method==='page'?'Reference detected on employer page':'Employer confirmation recorded by user'}
 ;(j.history??=[]).push(today()+' · Receipt recorded')
}
function recordReceipt(id){
 const j=db.jobs.find(k=>k.id===id)
 if(!j?.attempt||j.attempt.state==='confirmed')return
 modal('Record employer confirmation','<p>'+esc(j.company+' · '+j.role)+'</p><p>Enter a receipt number or confirmation from the employer. A click alone is insufficient.</p>'+field('receipt','Confirmation reference','','text','required maxlength=350')+field('date','Submission date',today(),'date','required max="'+today()+'"'),'Mark applied',x=>{confirmJob(j,x.receipt,x.date);finish()})
}
function bridgeRequest(j,id,resume){
 return new Promise(resolve=>{
 const el=document.documentElement
 function finish(result){
  document.removeEventListener('hp-response',listener)
  clearTimeout(timer);resolve(result)
 }
 function listener(){
  try{
   const message=JSON.parse(el.dataset.hpResult)
   if(message.id===id&&['paused','review','attempted','unknown','stopped','receipt'].includes(message.result?.state))finish(message.result)
  }catch{}
 }
 const timer=setTimeout(()=>finish({state:'unknown',reason:'Timed out. Check for a receipt before continuing.'}),45000)
 document.addEventListener('hp-response',listener)
 el.dataset.hpRequest=JSON.stringify({id,resume,url:j.url,title:j.role})
 document.dispatchEvent(new Event('hp-apply'));delete el.dataset.hpRequest
 })
}
async function autoApply(id){
 const j=suggestions.find(j=>j.id===id)
 if(!j||!autoURL(j)||db.jobs.some(o=>unique(j,o)))throw Error('Review the saved role first.')
 if(document.documentElement.dataset.hpInstalled!=='0.8')throw Error('Load the v0.8 Chrome extension and reload this page.')
 if(!key||syncError)throw Error('Resolve the workspace save error first.')
 const request=jid(),form=$('f')
 j.attempt={id:request,state:'unknown',time:new Date().toISOString(),reason:'No outcome recorded. Check the employer page.'}
 j.status='Review';db.jobs.unshift(j)
 persist();await saveQueue
 if(syncError||!$('box').open||form!==$('f')||!$('attachCV')||j.attempt.id!==request){render();throw Error('Stopped before opening the employer page. Check Needs review.')}
 const response=bridgeRequest(j,request)
 closeBox();render()
 const result=await response
 if(!key||!db.jobs.includes(j)||j.attempt.id!==request||j.attempt.state==='confirmed')return
 if(result.state==='stopped'){
  db.jobs=db.jobs.filter(o=>o!==j);delete j.attempt;j.status='Saved'
 }else{
  Object.assign(j.attempt,result)
  if(result.state==='receipt'&&/^[a-z0-9-]{5,64}$/i.test(result.receipt||''))confirmJob(j,result.receipt,today(),'page')
  ;(j.history??=[]).push(today()+' · '+result.reason)
 }
 persist()
 if(view!==6&&!$('box').open)render()
 toast(result.reason)
}
function resumeStep(id){
 const j=db.jobs.find(k=>k.id===id),prior=j?.attempt
 if(prior?.state!=='paused'||!prior.resume||Date.now()>=prior.until)throw Error('Session expired. Complete the application manually.')
 modal('Resume · '+j.company,'<p>'+esc(j.role)+'</p><p>Complete the missing fields and advance in the original employer tab first. Only continue if the application has not been submitted. HirePilot can advance through compatible steps.</p><label>Optional PDF for this step<input type=file id=attachCV accept=".pdf"></label>','Resume next step',async(_,form)=>{
  if(!key||syncError||j.attempt!==prior||document.documentElement.dataset.hpInstalled!=='0.8')throw Error('Check the extension and workspace before resuming.')
  const request=jid()
  j.attempt={...prior,id:request,state:'unknown',resume:null,reason:'Check the original employer tab before continuing.'}
  persist();await saveQueue
  if(syncError||!key||!$('box').open||form!==$('f')||j.attempt.id!==request){j.attempt=prior;persist();return}
  const response=bridgeRequest(j,request,prior.resume)
  closeBox();render()
  const result=await response
  if(!key||!db.jobs.includes(j)||j.attempt.id!==request||j.attempt.state==='confirmed')return
  if(result.state==='stopped')j.attempt=result.localCancel?prior:{...prior,state:'review',resume:null,reason:result.reason}
  else Object.assign(j.attempt,result)
  if(result.state==='receipt'&&/^[a-z0-9-]{5,64}$/i.test(result.receipt||''))confirmJob(j,result.receipt,today(),'page')
  ;(j.history??=[]).push(today()+' · '+result.reason)
  persist();render();toast(result.reason)
 })
}
