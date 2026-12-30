'use strict'
let batchStatus={items:[],used:0},syncBusy=false
let batchNotice=''
function showBatchNotice(message,focus=false){
 batchNotice=message
 for(const id of ['queueNotice','approvalNotice']){
  const el=$(id)
  if(!el)continue
  el.hidden=!message
  el.textContent=message
  if(focus&&id==='approvalNotice')el.scrollIntoView?.({block:'nearest'})
 }
}
function batchCall(cmd,data={}){
 if(document.documentElement.dataset.hpInstalled!=='0.8')return Promise.reject(Error('Load the updated HirePilot extension and reload this page.'))
 return new Promise((resolve,reject)=>{
  const id=jid(),el=document.documentElement
  const finish=r=>{
   document.removeEventListener('hp-batch-result',handle);clearTimeout(timer)
   if(!r||r.error)reject(Error(r?.error||'Queue status unavailable. Check before retrying.'))
   else resolve(r)
  }
  function handle(){const msg=JSON.parse(el.dataset.hpBatchReply);if(msg.id===id)finish(msg.response)}
  const timer=setTimeout(()=>finish(),60000)
  document.addEventListener('hp-batch-result',handle)
  el.dataset.hpBatch=JSON.stringify({id,cmd,email:db.profile.email,...data})
  document.dispatchEvent(new Event('hp-batch'));delete el.dataset.hpBatch
 })
}
function updateAttempts(rows){
 let dirty=false
 for(const r of rows){
  const j=db.jobs.find(x=>x.attempt?.id===r.id&&x.url===r.url)
  if(!j||j.attempt.state==='confirmed'||(j.attempt.state===r.state&&j.attempt.reason===r.reason))continue
  const a=j.attempt
  Object.assign(a,{state:r.state,reason:r.reason||'Waiting for Chrome',fields:r.fields||[],issues:r.issues||[],step:r.step,resume:r.resume,until:r.until})
  if(r.state==='cancelled'){j.status='Saved';delete j.attempt;(j.history??=[]).push(today()+' · '+r.reason);dirty=true;continue}
  if(r.state==='receipt'&&/^[a-z0-9-]{5,64}$/i.test(r.receipt||''))confirmJob(j,r.receipt,new Date((r.started||Date.now())+19800000).toISOString().slice(0,10),'page')
  else j.status=r.state==='queued'?'Queued':'Review'
  ;(j.history??=[]).push(today()+' · '+a.reason);dirty=true
 }
 return dirty
}
async function syncBatch(cmd='status'){
 const report=t=>{if($('syncStatus'))$('syncStatus').textContent=t}
 if(!key||syncError)return report('Unlock your workspace and resolve save errors first.')
 if(document.documentElement.dataset.hpInstalled!=='0.8')return report('Extension missing. Enable HirePilot in Chrome, then reload this page.')
 if(syncBusy)return report('Sync in progress…')
 report('Syncing with Chrome…')
 syncBusy=true
 try{
 if(cmd==='status'&&directPair())await checkPair()
 const r=await batchCall(cmd)
 if(!key)return
 if(!Array.isArray(r.items))throw Error('Unexpected extension response. Reload the extension and this page.')
 report('Chrome responded at '+new Date().toLocaleTimeString()+' · '+(r.items.length?'Queue synced.':'No queue returned for this profile.'))
 batchStatus=r
 const changed=updateAttempts(r.items)
 if(changed)persist()
 if(view===8)batchProgress()
 else if(changed&&!$('box').open&&view===0)refreshCards()
 }catch(e){report(e.message);if(view===8)toast(e.message)}
 finally{syncBusy=false}
}
function batchProgress(){
 const el=$('batchProgress');if(!el)return
 const jobs=db.jobs.filter(j=>j.attempt?.batch)
 const replies=(db.outbox||[]).filter(r=>r.replyAt).map(r=>'<p>'+esc(r.email)+' · '+esc(readable(new Date(r.replyAt).toISOString().slice(0,10)))+' · '+(r.interview?'Possible interview or assessment. Check Gmail.':'Reply detected')+'</p>').join('')
 const signals=(db.mailSuggestions||[]).slice(0,20).map(r=>'<div class="bar qrow"><div><strong>'+esc(r.company)+' · '+esc(r.signal)+'</strong><small>'+esc(readable(new Date(r.date).toISOString().slice(0,10))+' · '+r.from+' · '+r.subject)+'</small><small>Header only. Open Gmail and verify the full message before changing the application stage.</small></div>'+btn('job:'+r.jobId,'Review record','ChevronRight')+'</div>').join('')
 const mailSummary=db.mailSync?'<p class=muted>Last read-only email sync '+esc(new Date(db.mailSync.checkedAt).toLocaleTimeString())+' · '+db.mailSync.scanned+' headers checked · '+db.mailSync.matches+' possible role matches · '+db.mailSync.failed+' unavailable.</p>':''
 const mailSection=signals||mailSummary?'<section class="panel pad stack"><div class=bar><h3>Recruitment email signals</h3>'+btn('mailSync','Sync now','RefreshCw','mini')+'</div>'+mailSummary+signals+'</section>':''
 const active=batchStatus.items.filter(r=>r.state==='queued').length
 const total=batchStatus.items.length
 const counts=[['Waiting',active],['Dispatched today',batchStatus.used],['Needs review',jobs.filter(j=>j.status==='Review').length],['Confirmed',jobs.filter(applied).length]]
 const progress='<div class="qmetrics">'+counts.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div>'+(total?'<progress aria-label="Queue processing" value="'+(total-active)+'" max="'+total+'"></progress>':'')
 const due=(db.outbox||[]).map((r,i)=>followTarget(r,db)?btn('followDraft:'+i,'Follow up · '+r.email,'Mail'):'').join('')
 const followups=(db.outbox||[]).map((r,i)=>r.followDraft&&['Draft opened','Pending'].includes(r.followupState)?'<div class="bar qrow"><div><strong>Follow-up · '+esc(r.email)+'</strong><small>'+(r.followupState==='Pending'?'Gmail send status is unknown. Check Gmail Sent before retrying.':'Mail-app draft opened. Confirm only after sending it.')+'</small></div>'+(r.followupState==='Draft opened'?btn('followSent:'+i,'Mark sent','Check'):'')+btn('followClear:'+i,'Clear after checking','X','mini')+'</div>':'').join('')
 el.innerHTML=progress+followups+due+replies+mailSection+'<div class="bar wrap"><h3>'+(active?(batchStatus.paused?'Paused':'Running'):'Queue history')+'</h3><div class="row wrap">'+(active?btn(batchStatus.paused?'continueBatch':'pauseBatch',batchStatus.paused?'Resume':'Pause')+btn('stopBatch','Cancel waiting'):'')+btn('checkBatch','Sync','RefreshCw')+'</div></div>'+jobs.map(j=>'<div class="bar qrow"><div><strong>'+esc(j.company)+'</strong> · '+esc(j.role)+'<small>'+esc(j.attempt.state==='queued'&&!batchStatus.items.some(r=>r.id===j.attempt.id)?'Session unavailable. Check the original browser and employer record.':j.attempt.reason)+'</small></div>'+btn('job:'+j.id,j.attempt.state,'ChevronRight')+'</div>').join('')
}
function candidates(){
 const fresh=suggestions.filter(j=>autoURL(j)&&!jobGate(j,db.profile)&&!db.jobs.some(x=>unique(x,j)))
 const saved=db.jobs.filter(j=>j.status==='Saved'&&!j.attempt&&autoURL(j)&&!jobGate(j,db.profile)&&suggestions.some(x=>x.url===j.url&&x.company===j.company&&x.role===j.role&&!jobGate(x,db.profile)))
 return [...fresh,...saved].sort((a,b)=>score(b)-score(a))
}
function updateMatching(){
 const status=$('matchStatus'),list=$('matchingJobs')
 if(!status||!list)return
 const refresh=document.querySelector('[data-a="reloadJobs"]')
 refresh.disabled=checking
 document.querySelector('[data-a=planBatch]').disabled=checking
 document.querySelector('[data-a=startPilot]').disabled=checking
 $('reviewBatch').disabled=checking
 $('pilotResult').textContent=''
 if(checking){
  status.textContent='Checking '+checked+' of '+sources.length+' boards · '+suggestions.length+' possible matches so far'
  list.setAttribute('aria-busy','true')
  for(const x of list.querySelectorAll('button,input'))x.disabled=true
  return
 }
 list.removeAttribute('aria-busy')
 const rows=candidates()
 const selected=new Set(Array.from(list.querySelectorAll('input:checked'),x=>x.dataset.choiceKey))
 const supported=new Set(rows.map(x=>x.url))
 const excluded=suggestions.filter(x=>!supported.has(x.url))
 const info=excluded.map(j=>{
  const reason=jobGate(j,db.profile)||(!autoURL(j)?'Apply on the employer site':'Already tracked or saved details need review')
  return '<div class="qrow"><a href="'+esc(j.url)+'" target="_blank" rel="noopener noreferrer">'+esc(j.company+' · '+j.role)+'</a><small>'+esc(reason)+'</small></div>'
 }).join('')
 const stats=seenAt?(checked-missing.length)+' of '+sources.length+' boards reached · '+suggestions.length+' matches · '+rows.length+' available for the queue · '+seenAt:'Refresh matches to search employer boards.'
 status.innerHTML='<strong>'+esc(stats)+'</strong>'+(missing.length?'<details><summary>'+missing.length+' boards unavailable</summary>'+esc(missing.join(', '))+'</details>':'')+(rows.length?'<a href="#matchingJobs">View eligible roles ↓</a>':'')
 const help=!parts(db.profile.skills).length?'Add your verified skills in My profile and save them first.':missing.length===sources.length?'No boards responded. Try again or add an official posting in Discover.':suggestions.length?'See the reasons below or open the employer’s posting directly.':'No matches yet. Check your roles, locations and experience in My profile.'
 list.innerHTML=rows.map(j=>'<div class="bar qrow"><label><input type=checkbox name=choice data-choice-key="'+esc(j.url)+'" value="'+esc(j.id)+'" '+(selected.has(j.url)?'checked':'')+'> '+esc(j.role)+' · '+esc(j.company)+'<small>'+esc(j.location+' · '+cash(j)+' · '+match(j).hit.join(', '))+'</small></label><a target=_blank rel="noopener noreferrer" href="'+esc(j.url)+'">Posting ↗</a></div>').join('')+
 (rows.length?'':'<p>'+esc(help)+'</p>')+
 (info?'<details><summary>Why '+excluded.length+' other matches need manual review</summary>'+info+'</details>':'')
 pilotCount()
}
function automationHome(){
 $('content').innerHTML='<div class="stack automation"><section class="panel pad stack"><div class="bar wrap"><h2>Application queue</h2>'+tag(document.documentElement.dataset.hpInstalled==='0.8'?'Extension detected':'Extension required')+'</div><p>Approve specific full-time roles. Chrome processes one per minute during your selected pairing (15 minutes or 2 hours), even with this dashboard closed. Keep Chrome running. A browser restart clears waiting work. Check the employer before retrying.</p><div class="row wrap">'+btn('connectProfile',directPair()?'Pair for 2 hours':'Prepare pairing','UserRound','main')+btn('reloadJobs','Refresh matches','RefreshCw')+btn('replies','Check recruiter replies','Mail')+btn('mailSync','Sync employer email headers','RefreshCw')+btn('mailRead',activeMailbox('metadata')?'Disconnect email sync':'Connect email sync','Mail')+'</div><strong id=pairState role=status>'+(directPair()?'Checking pairing…':'Legacy extension · Pairing status unavailable')+'</strong>'+(directPair()?'':'<details><summary>Upgrade for one-click pairing and status checks</summary><p><a href="/HirePilot-0.8.0.zip" download>Download HirePilot 0.8.0</a> and unzip. With no batch running, disable the old HirePilot in chrome://extensions. Enable Developer mode, click Load unpacked, choose the extracted folder, then reload this page. Keep only one copy enabled.</p></details>')+'<div id=queueNotice role=status hidden></div><div id=matchStatus role=status></div><small id=syncStatus role=status>Checking extension connection…</small></section><section class="panel pad stack" id=batchProgress></section><form id=batchForm class="panel pad stack"><h2>Batch settings</h2><p>Check posted pay, work authorization and eligibility yourself. Unknown pay does not guarantee your target. The limit counts queue attempts across this extension, resetting at midnight in India.</p><div class=grid>'+field('limit','Daily queue limit',db.queueLimit||1,'number','min=1 max=100 required')+'<label>Shared resume PDF · optional<input id=batchCV type=file accept="application/pdf"></label></div><div class="row wrap">'+btn('savePDF','Remember PDF here','Lock')+btn('forgetPDF','Forget PDF','Trash2')+'<small id=cvStatus role=status>Optional encrypted storage on this browser only.</small></div>'+pilotPanel()+'<div id=approvalNotice role=status hidden></div><div class="bar wrap pilotReview"><strong id=pilotCount></strong><button type=submit class=main id=reviewBatch disabled>Review selection</button></div><div id=matchingJobs></div></form></div>'
 bindPilot();updateMatching()
 showBatchNotice(batchNotice)
 batchProgress();syncBatch()
 $('batchForm').onsubmit=async e=>{
 e.preventDefault()
 if(checking||e.currentTarget.dataset.busy)return toast('Please wait for the current operation.')
 const f=e.currentTarget,data=new FormData(f),ids=data.getAll('choice'),limit=Number(data.get('limit'))
 const selected=candidates().filter(j=>ids.includes(j.id))
 if(!selected.length||selected.length!==ids.length||selected.length>limit)return toast('Select eligible roles within the limit.')
 if(!key||syncError||document.documentElement.dataset.hpInstalled!=='0.8')return toast('Check extension and workspace first.')
 if(batchStatus.used+selected.length>limit)return toast('Selection exceeds today’s remaining queue limit.')
 if(batchStatus.items.some(x=>x.state==='queued'))return toast('Finish the current batch or cancel waiting roles first.')
 if(directPair()){
  f.dataset.busy='yes'
  let paired
  try{paired=await checkPair()}finally{delete f.dataset.busy}
  if(!paired||f!==$('batchForm')||!key||checking)return showBatchNotice('No batch sent. Check pairing at the top of Automation.',true)
 }
 const attached=$('batchCV').files[0]
 if(attached&&(attached.size>3000000||!attached.name.toLowerCase().endsWith('.pdf')))return toast('Use a PDF up to 3 MB.')
 f.dataset.busy='yes'
 const originals=db.jobs.filter(j=>selected.includes(j))
 const items=selected.map(j=>({id:jid(),url:j.url,title:j.company+' · '+j.role+' · '+j.location+' · '+cash(j)+(f.querySelector('#batchCV').files.length?'':' · No resume attached')}))
 const jobs=selected.map((j,i)=>({...j,resume:attached?.name||j.resume||'',status:'Review',attempt:{id:items[i].id,batch:true,state:'unknown',time:new Date().toISOString(),reason:'Awaiting queue acknowledgement. Check before retrying.'}}))
 f.querySelector('button[type=submit]').disabled=true
 try{
 db.queueLimit=limit;db.jobs=[...jobs,...db.jobs.filter(j=>!originals.includes(j))];persist();await saveQueue
 if(syncError||!key||f!==$('batchForm')||attached!==$('batchCV').files[0]||checking){
  db.jobs=[...originals,...db.jobs.filter(j=>!jobs.includes(j))]
  throw Error('Selection changed before approval. No batch sent.')
 }
 showBatchNotice('Waiting for Chrome approval. No queue acknowledgement yet.')
 const result=await batchCall('start',{items,limit,email:db.profile.email})
 if(!result.ok)throw Error('Check extension status before retrying.')
 showBatchNotice('Chrome accepted the batch. Check Queue history for employer confirmation.',true)
 await syncBatch();toast('Approved queue sent to Chrome.')
 }catch(e){
 const pairing=e.message==='Pair this profile first.'
 showBatchNotice(pairing?'Chrome rejected this batch before dispatch. Pair here using the HirePilot extension in Chrome. Choose 2 hours for approved batches, click Pair from My profile and approve sharing. Wait for “Paired” in the extension, then run again.':e.message,true)
 if(e.message==='Cancelled before dispatch.'||e.message==='Pair this profile first.'||e.message==='Check links and daily allowance.'||e.message==='Finish or cancel the current batch.'||e.message==='Invalid PDF.'||e.message==='Choose a PDF up to 3 MB.')db.jobs=[...originals,...db.jobs.filter(j=>!jobs.includes(j))]
 persist();toast(e.message)
 }finally{delete f.dataset.busy;if(view===8&&f===$('batchForm')){updateMatching();batchProgress()}}
 }
}
document.addEventListener('click',async e=>{
 const a=e.target.closest('[data-a]')?.dataset.a
 if(!key)return
 if(a==='reloadJobs'){if(checking)return toast('Search is running.');await findMatches()}
 const cmd={pauseBatch:'pause',continueBatch:'resume',stopBatch:'cancel',checkBatch:'status'}[a]
 if(cmd)syncBatch(cmd)
})
setInterval(()=>{if(key&&db.jobs.some(j=>j.attempt?.batch&&['queued','unknown'].includes(j.attempt.state)))syncBatch()},15000)

function directPair(){return document.documentElement.dataset.hpPair==='1'}
async function checkPair(){
 if(!directPair())return
 const slot=$('pairState')
 if(!slot)return
 try{
  const r=await batchCall('pairStatus')
  slot.textContent=r.paired?'Paired until '+new Date(r.until).toLocaleTimeString():r.reason+' Click Pair for 2 hours.'
  return r.paired
 }catch(e){slot.textContent=e.message;return false}
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-a=connectProfile]')
 if(!button||!key||view!==8||button.disabled)return
 button.disabled=true
 try{
  const profile=pairProfile()
  if(!profile.name?.trim()||!profile.email?.trim())throw Error('Save your name and application email in My profile first.')
  if(directPair()){
   await batchCall('pair',{profile})
   if(await checkPair())showBatchNotice('Chrome verified the saved profile. Run Autopilot when ready. No application was sent by pairing.')
  }else{
   if(!confirm('Allow a single profile transfer to the HirePilot extension within 90 seconds for a 2-hour pairing? This shares saved contact, education, experience, links, location and reusable answers for '+profile.email+'.'))return
   pairGrant={until:Date.now()+90000,data:JSON.stringify(profile)}
   const grant=pairGrant
   setTimeout(()=>{if(pairGrant===grant)pairGrant=null},90000)
   showBatchNotice('Within 90 seconds, click H in the Chrome toolbar → 2 hours for approved batches → Pair from My profile. Wait for “Paired” in the popup. No application has been sent by this step.')
  }
 }catch(e){showBatchNotice(e.message)}finally{button.disabled=false}
})
