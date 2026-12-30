import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const root=path.resolve(new URL('..',import.meta.url).pathname)
const chromeCandidates=[process.argv[2],process.env.CHROME_BIN,'/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing','/Applications/Chromium.app/Contents/MacOS/Chromium','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean)
const chromePath=chromeCandidates.find(file=>fs.existsSync(file))
assert.ok(chromePath,'Set CHROME_BIN to Chrome for Testing or Chromium for read-only live form preview checks.')
const targets=[
 ['ION Group','https://jobs.lever.co/ion/6f66cbb4-c882-4234-b84e-68baea56e1ea/apply'],
 ['ION Group · 2027 Technical Product Analyst','https://jobs.lever.co/ion/83539ab9-431f-43e3-9179-f891eeb16db9/apply'],
 ['AiPrise','https://jobs.ashbyhq.com/aiprise/3763c791-a387-4078-9ca4-00cbfbf9b1a6/?departmentId=4db990c1-06aa-46d4-8472-65cd9936b406&employmentType=FullTime&locationId=4d52c6a2-1639-4470-880f-621fadcf6e1f'],
 ['Stripe','https://job-boards.greenhouse.io/stripe/jobs/8130876']
]

async function until(fn,message,timeout=30000){
 const end=Date.now()+timeout
 while(Date.now()<end){const value=await fn();if(value)return value;await delay(150)}
 throw Error(message)
}
class DevTools{
 constructor(socket){this.socket=socket;this.sequence=0;this.pending=new Map();this.listeners=new Map();socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.id){const pending=this.pending.get(message.id);if(!pending)return;this.pending.delete(message.id);clearTimeout(pending.timer);if(message.error)pending.reject(Error(message.error.message));else pending.resolve(message.result);return}for(const handler of this.listeners.get(message.method)||[])handler(message.params,message.sessionId)})}
 on(method,handler){const handlers=this.listeners.get(method)||[];handlers.push(handler);this.listeners.set(method,handlers)}
 send(method,params={},sessionId){const id=++this.sequence;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Chrome DevTools timed out on '+method))},20000);this.pending.set(id,{resolve,reject,timer});this.socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))})}
}

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hirepilot-preview-live-'))
const profile=path.join(temp,'chrome-profile')
const action=fs.readFileSync(path.join(root,'extension/action.js'),'utf8').trim()
const browser=spawn(chromePath,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--no-first-run','--no-default-browser-check','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'})
let devtools
const blocked=[]
try{
 const activePort=path.join(profile,'DevToolsActivePort')
 await until(()=>fs.existsSync(activePort),'Chrome did not expose DevTools.')
 const [port,browserPath]=fs.readFileSync(activePort,'utf8').trim().split('\n')
 const socket=new WebSocket(`ws://127.0.0.1:${port}${browserPath}`)
 await once(socket,'open');devtools=new DevTools(socket)
 const {targetId}=await devtools.send('Target.createTarget',{url:'about:blank'})
 const {sessionId}=await devtools.send('Target.attachToTarget',{targetId,flatten:true})
 await devtools.send('Runtime.enable',{},sessionId);await devtools.send('Page.enable',{},sessionId)
 await devtools.send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.__hpPreviewSubmits=0;document.addEventListener("submit",event=>{globalThis.__hpPreviewSubmits++;event.preventDefault();event.stopImmediatePropagation()},true)'},sessionId)
 await devtools.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]},sessionId)
 devtools.on('Fetch.requestPaused',({requestId,request},currentSession)=>{
  const allowed=['GET','HEAD'].includes(request.method)
  if(!allowed)blocked.push({method:request.method,host:(()=>{try{return new URL(request.url).hostname}catch{return 'invalid'}})()})
  devtools.send(allowed?'Fetch.continueRequest':'Fetch.failRequest',allowed?{requestId}:{requestId,errorReason:'BlockedByClient'},currentSession).catch(()=>{})
 })
 for(const [company,url] of targets){
  await devtools.send('Page.navigate',{url},sessionId)
  await until(async()=>{try{const {result}=await devtools.send('Runtime.evaluate',{expression:'document.readyState',returnByValue:true},sessionId);return result.value==='complete'}catch{return false}},company+' page did not finish loading.',45000)
  await delay(1700)
  const expression=`(${action})({},location.href,'','preview')`
  let {result,exceptionDetails}=await devtools.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId)
  assert.equal(exceptionDetails,undefined,company+' preview function failed.')
  let preview=result.value
  const applicationField=/resume|\bcv\b|phone|\bname\b|email|linkedin|portfolio|cover letter|education|experience/i
  const looksLikeApplication=value=>value.controls.some(field=>applicationField.test(field.label))||value.buttons.some(button=>button.type==='submit'&&/^submit application$/i.test(button.label.trim()))
  if(!looksLikeApplication(preview)){
   const opened=await devtools.send('Runtime.evaluate',{expression:`(()=>{const rows=[...document.querySelectorAll('a,button,[role="button"]')];const button=rows.find(x=>{if(x.disabled||x.closest('form'))return false;if(x.tagName==='BUTTON'&&x.type!=='button')return false;if(x.matches('input'))return false;return /^(apply|apply now|apply for this job|apply for this role)$/i.test(String(x.innerText||x.textContent||'').trim().replace(/\\s+/g,' '))});if(!button)return false;button.click();return true})()`,returnByValue:true},sessionId)
   if(opened.result.value){
    preview=await until(async()=>{try{const refreshed=await devtools.send('Runtime.evaluate',{expression:`(${action})({},location.href,'','preview')`,returnByValue:true,awaitPromise:true},sessionId);return !refreshed.exceptionDetails&&refreshed.result.value?.state==='preview'?refreshed.result.value:false}catch{return false}},company+' application preview did not settle after opening its Apply link.',25000)
   }
  }
  assert.equal(preview?.state,'preview',company+' preview did not return a read-only result.')
  const {result:submits}=await devtools.send('Runtime.evaluate',{expression:'globalThis.__hpPreviewSubmits',returnByValue:true},sessionId)
  assert.equal(submits.value,0,company+' preview attempted a form submission; the harness prevented it.')
  const applicationFields=preview.controls.filter(field=>applicationField.test(field.label)).length
  const dropdowns=preview.controls.filter(field=>field.type==='select-one'||field.type==='combobox'||field.type==='listbox').length
  const uploads=preview.controls.filter(field=>field.type==='file').length
  const textareas=preview.controls.filter(field=>field.type==='textarea').length
  const labels=preview.controls.map(field=>field.label.trim().slice(0,70)).filter(Boolean).slice(0,8).join(', ')||'none labelled'
  console.log(`${company}: ${preview.forms} form(s), ${preview.controls.length}${preview.moreControls?'+':''} visible controls, ${applicationFields} application-like fields, ${dropdowns} dropdowns, ${uploads} file inputs, ${textareas} textareas, ${preview.nextSteps} next/continue controls, CAPTCHA ${preview.hasCaptcha?'present':'not detected'}, declarations ${preview.declaration?'present':'not detected'}. Labels: ${labels}.`)
 }
 console.log(`Live browser preview completed in an isolated profile. Blocked non-GET requests: ${blocked.length}. No form was filled or submitted.`)
}finally{
 try{devtools?.socket.close()}catch{}
 browser.kill('SIGTERM')
 await once(browser,'exit').catch(()=>{})
 fs.rmSync(temp,{recursive:true,force:true})
}
