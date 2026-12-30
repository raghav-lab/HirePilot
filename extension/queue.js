// Private queue entries live only in this Chrome session. Durable counters contain no profile.
const qstore=chrome.storage.session
const dayIST=()=>new Date(Date.now()+19800000).toISOString().slice(0,10)
const safeJob=url=>{
 try{
  const u=new URL(url)
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
   ({'jobs.lever.co':/^\/[\w.-]+\/[\w-]+(\/apply)?\/?$/,'job-boards.greenhouse.io':/^\/[\w.-]+\/jobs\/\d+\/?$/,'jobs.ashbyhq.com':/^\/[\w.-]+\/[\w-]+(\/application)?\/?$/})[u.hostname]?.test(u.pathname)
 }catch{return false}
}
const quota=async()=>{const c=(await chrome.storage.local.get('daily')).daily;return c?.day===dayIST()?c.used:0}
const qlock=fn=>navigator.locks.request('hirepilot-dispatch',fn)
async function queueCommand(m,origin){
 return qlock(async()=>{
 const {batch,p,expires,pairedOrigin}=await qstore.get(['batch','p','expires','pairedOrigin'])
 if(m.cmd==='pairStatus'){
  const reason=!p?.email||!p.name?'No saved pairing.':pairedOrigin!==origin?'Paired with a different site.':!Number.isFinite(expires)||Date.now()>=expires?'Pairing expired.':p.email!==m.email?'Application email changed.':''
  return {paired:!reason,reason,until:reason?0:expires}
 }
 if(m.cmd==='pair'){
  if(!m.profile?.name||!m.email||m.profile.email!==m.email||typeof m.email!=='string'||!m.email.includes('@'))throw Error('Save your name and application email first.')
  if(batch?.expires>Date.now()&&batch.items.some(j=>j.state==='queued'))throw Error('Finish or cancel the current batch before pairing again.')
  const until=Date.now()+7200000
  await chrome.alarms.create('hp-expire',{when:until})
  await qstore.set({p:m.profile,pairedOrigin:origin,expires:until})
  return {paired:true,until}
 }
 const used=await quota()
 if(m.cmd==='start'){
  if(!p||!p.email||!p.name||pairedOrigin!==origin||Date.now()>=expires||p.email!==m.email)throw Error('Pair this profile first.')
  if(batch?.items.some(x=>x.state==='queued')&&batch.expires>Date.now())throw Error('Finish or cancel the current batch.')
  if(!Array.isArray(m.items)||!m.items.length||!Number.isInteger(m.limit)||m.limit>100||m.limit<1||m.items.length>m.limit-used||m.items.some(j=>!safeJob(j.url)||!/^[\w-]{36}$/.test(j.id))||new Set(m.items.map(x=>canonical(new URL(x.url)))).size!==m.items.length)throw Error('Check links and daily allowance.')
  if(m.pdf&&(!m.pdf.startsWith('JVBER')||m.pdf.length>4000000))throw Error('Invalid PDF.')
  const items=m.items.map(({id,url})=>({id,url,state:'queued'}))
  await qstore.set({batch:{items,origin,email:p.email,expires,limit:m.limit,day:dayIST(),pdf:m.pdf||'',paused:false}})
  await chrome.alarms.create('hp-run',{when:Date.now()+2000,periodInMinutes:1})
  return {ok:true}
 }
 if(!batch||origin!==batch.origin||batch.email!==m.email)return {used,items:[]}
 if(m.cmd==='cancel'||m.cmd==='pause'||m.cmd==='resume'){
  batch.paused=m.cmd!=='resume'
  if(m.cmd==='cancel'){
   for(const j of batch.items)if(j.state==='queued')Object.assign(j,{state:'cancelled',reason:'Cancelled before dispatch.'})
   delete batch.pdf
  }
  await qstore.set({batch})
 }
 return {used,items:batch.items,paused:batch.paused,expires:batch.expires}
 })
}
async function tick(){
 return qlock(async()=>{
 const {batch:b,expires,p,pairedOrigin}=await qstore.get(['batch','expires','p','pairedOrigin'])
 if(!b)return chrome.alarms.clear('hp-run')
 const pending=b.items.filter(x=>x.state==='queued')
 const used=await quota()
 const expired=!p||b.origin!==pairedOrigin||b.expires!==expires||Date.now()>=expires||b.day!==dayIST()||used>=b.limit
 if(expired||!pending.length){
  for(const x of pending)Object.assign(x,{state:'cancelled',reason:'Pairing or daily allowance expired before dispatch.'})
  delete b.pdf;await qstore.set({batch:b});return chrome.alarms.clear('hp-run')
 }
 if(b.paused)return
 const j=pending[0]
 Object.assign(j,{state:'unknown',reason:'Dispatch started. Check the employer page before retrying.',started:Date.now()})
 await qstore.set({batch:b})
 await chrome.storage.local.set({daily:{day:dayIST(),used:used+1}})
 const result=await new Promise(resolve=>dispatchApply({task:'apply',url:j.url,pdf:b.pdf,background:true},{origin:b.origin,frameId:0},resolve))
 Object.assign(j,result)
 if(!b.items.some(x=>x.state==='queued'))delete b.pdf
 if((await qstore.get('batch')).batch?.expires===b.expires)await qstore.set({batch:b})
 })
}
async function expire(){
 const all=await qstore.get(null)
 if(Date.now()<all.expires)return
 await qstore.remove(['p','pairedOrigin',...Object.keys(all).filter(k=>k.startsWith('step:'))])
 if(all.batch){
  delete all.batch.pdf
  for(const item of all.batch.items)if(item.state==='queued')Object.assign(item,{state:'cancelled',reason:'Pairing expired before dispatch.'})
  await qstore.set({batch:all.batch})
 }
}
chrome.alarms.onAlarm.addListener(a=>{
 if(a.name==='hp-run')tick().catch(()=>{})
 if(a.name==='hp-expire')qlock(expire).catch(()=>{})
})
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(m.task!=='queue'||!trusted.includes(sender.origin)||sender.frameId!==0)return
 queueCommand(m,sender.origin).then(reply).catch(e=>reply({error:e.message}))
 return true
})
