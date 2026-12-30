importScripts('action.js','receipt.js')
const trusted=['https://hirepilot-workspace-rc27.appreciativesycamore512.chatgpt.site','http://127.0.0.1:9031']
function canonical(u){return u.origin+u.pathname.replace(/\/apply\/?$/,'').replace(/\/$/,'')}
async function claim(u,email){
 const bytes=new TextEncoder().encode(email.trim().toLowerCase()+'|'+canonical(u))
 const digest=await crypto.subtle.digest('SHA-256',bytes)
 const marker='hp:'+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
 return navigator.locks.request(marker,async()=>{
  if((await chrome.storage.local.get(marker))[marker])return false
  await chrome.storage.local.set({[marker]:Date.now()})
  return true
 })
}
const stopped=reason=>({state:'stopped',reason})
function dispatchApply(msg,sender,respond){
 if(!trusted.includes(sender.origin)||sender.frameId!==0||msg.task!=='apply')return
 async function work(){
 const u=new URL(msg.url)
 if(u.protocol!=='https:'||u.username||u.password||u.port||!['jobs.lever.co','job-boards.greenhouse.io','jobs.ashbyhq.com'].includes(u.hostname))return 'Use the employer link for this role.'
 const {p,expires,pairedOrigin}=await chrome.storage.session.get(['p','expires','pairedOrigin'])
 if(pairedOrigin!==sender.origin)return stopped('Pair your profile from this site first.')
 if(!p?.name||!p?.email||Date.now()>expires)return 'Pair the extension from My profile first.'
 const applyURL=u.hostname==='jobs.lever.co'&&!u.pathname.endsWith('/apply')
 if(applyURL)u.pathname=u.pathname.replace(/\/$/,'')+'/apply'
 if(msg.resume){
  if(!/^[a-f0-9-]{36}$/.test(msg.resume))return stopped('Invalid session.')
  const slot='step:'+msg.resume
  return navigator.locks.request(slot,async()=>{
   const session=(await chrome.storage.session.get(slot))[slot]
   if(!session||(session.initial||session.href)!==u.href||session.expires!==expires||session.origin!==sender.origin)return stopped('Session unavailable. Finish on the employer page.')
   await chrome.storage.session.remove(slot)
   return runSteps(session,msg.pdf,p)
  })
 }
 const tab=await chrome.tabs.create({url:u.href,active:!msg.background})
 for(let tries=0;tries<30;tries++){
 await new Promise(r=>setTimeout(r,500))
 const current=await chrome.tabs.get(tab.id)
 if(current.status!=='complete')continue
 if(current.url!==u.href||Date.now()>expires)return 'Page changed. Review manually.'
 const now=await chrome.storage.session.get(['p','expires'])
 if(!now.p||now.expires!==expires||now.p.email!==p.email)return stopped('Pairing changed. Pair again.')
 if(!await claim(u,p.email))return {state:'unknown',reason:'Existing attempt on this device. Check the employer page.'}
 return runSteps({tabId:tab.id,origin:sender.origin,initial:u.href,href:u.href,expires,step:1,id:crypto.randomUUID(),fields:[]},msg.pdf,p)
 }
 return 'Page still loading. Review manually.'
 }
 async function runSteps(s,pdf,p){
 const u=new URL(s.href),tab={id:s.tabId}
 const pause=async(reason,issues=[])=>{
  s.manual=true
  const resume=crypto.randomUUID()
  await chrome.storage.session.set({['step:'+resume]:s})
  return {state:'paused',reason,fields:s.fields,issues,resume,step:s.step-1,until:s.expires}
 }
 for(let poll=0;poll<20;poll++){
 const now=await chrome.storage.session.get(['p','expires'])
 const current=await chrome.tabs.get(tab.id)
 if(!now.p||s.expires!==now.expires||Date.now()>=s.expires||now.p.email!==p.email)return stopped('Pairing changed. Finish manually.')
 if(current.status!=='complete'){await new Promise(r=>setTimeout(r,300));continue}
 if(current.url!==s.href){
  const page=new URL(current.url)
  const expected=new URL(s.href)
  expected.searchParams.set('step',String(s.step))
  if(s.step<2||page.href!==expected.href)return stopped('Page changed. Finish manually.')
  s.manual=true;s.href=page.href;s.cross=true;delete s.documentId
 }
 const target={tabId:s.tabId,...(s.documentId?{documentIds:[s.documentId]}:{})}
 const [result]=await chrome.scripting.executeScript({target,func:attempt,args:[p,s.href,pdf||'','apply',[],{id:s.id,step:s.step,manual:!!s.manual,cross:!!s.cross}]})
 const outcome=result.result
 if(outcome.state==='waiting'){
  await new Promise(r=>setTimeout(r,250))
  continue
 }
 s.fields.push(...outcome.fields)
 outcome.fields=s.fields
 outcome.step=s.step
 if(['advanced','paused'].includes(outcome.state)){
  if(!result.documentId||s.step>=5)return {...outcome,state:'review',reason:'Finish on the employer page.'}
  s.cross=false
  if(outcome.attached)pdf=''
  s.documentId=result.documentId
  s.step++
  if(outcome.state==='paused')return pause(outcome.reason,outcome.issues)
  await new Promise(r=>setTimeout(r,350))
  continue
 }
 if(outcome?.state==='attempted'){
  for(let i=0;i<8;i++){
   await new Promise(r=>setTimeout(r,650))
   try{
    const tabNow=await chrome.tabs.get(tab.id)
    if(tabNow.status!=='complete')continue
    if(new URL(tabNow.url).origin!==u.origin)break
    const [check]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:receipt,args:[u.href]})
    if(check.result)return {...outcome,state:'receipt',receipt:check.result,reason:'Employer confirmation and reference detected.'}
   }catch{break}
  }
 }
 return outcome
 }
 return pause('Waiting for the next step. Check the employer tab before resuming.')
 }
 work().then(r=>respond(typeof r==='string'?stopped(r):r)).catch(()=>respond({state:'unknown',reason:'Check the employer tab. No automatic retry.'}))
 return true
}
chrome.runtime.onMessage.addListener(dispatchApply)
importScripts('queue.js')
