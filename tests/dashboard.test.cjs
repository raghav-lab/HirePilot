const {JSDOM}=require('jsdom')
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
async function until(fn){
 for(let i=0;i<300;i++){if(fn())return;await new Promise(ok=>setTimeout(ok,30))}
 throw Error('UI condition timed out: '+fn)
}
function boot(cipher){
 const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{runScripts:'outside-only',url:'https://workspace.example.org/',pretendToBeVisual:true})
 const w=dom.window,d=w.document
 Object.defineProperty(w,'crypto',{value:crypto})
 if(cipher)w.localStorage.setItem('hirepilot-v1',cipher)
 Object.assign(w,{TextEncoder,TextDecoder,structuredClone,scrollTo(){},alert:m=>{throw Error(m)},fetch:async()=>({ok:true,json:async()=>[]})})
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
 w.HTMLDialogElement.prototype.close=function(){this.open=false}
 w.eval(Array.from(d.scripts,n=>fs.readFileSync('web/'+n.getAttribute('src'),'utf8')).join('\n;\n')+'\n;window.flushVault=()=>saveQueue')
 return {w,d}
}
test('create, save, render React, visit all screens and reopen encrypted profile',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await until(()=>d.querySelector('#f'))
 const pw='Test-only private password'
 for(const [name,value] of Object.entries({name:'QA User',email:'qa@example.org',pw,again:pw}))d.querySelector('[name='+name+']').value=value
 d.querySelector('#f').requestSubmit();await until(()=>d.querySelector('#profile'))
 d.querySelector('[name=classX]').value='2020'
 d.querySelector('[name=skills]').value='Java, Python'
 const old=w.localStorage.getItem('hirepilot-v1')
 d.querySelector('#profile').requestSubmit()
 await until(()=>d.querySelector('.pilot')&&w.localStorage.getItem('hirepilot-v1')!==old)
 assert.match(d.body.textContent,/Welcome back, QA/)
 assert.equal(d.querySelectorAll('.opportunity').length,0)
 const routeChecks=[['Overview','.pilot'],['Discover','#list'],['Applications','#list'],['Needs review','#list'],['Contacts','#contacts'],['Outreach','#contacts'],['My profile','#profile'],['Settings','h2'],['Automation','#batchForm']]
 for(const [i,[title,selector]] of routeChecks.entries()){
  d.querySelector('nav [data-a="go:'+i+'"]').click()
  assert.equal(d.querySelector('header strong').textContent,title)
  await until(()=>d.querySelector(selector))
 }
 const cipher=w.localStorage.getItem('hirepilot-v1')
 assert.ok(!cipher.includes('QA User'))
 const other=boot(cipher);t.after(async()=>{await other.w.flushVault();other.w.close()})
 await until(()=>other.d.querySelector('#f'))
 other.d.querySelector('[name=pw]').value=pw;other.d.querySelector('#f').requestSubmit()
 await until(()=>other.d.querySelector('.pilot'))
 other.d.querySelector('nav [data-a="go:6"]').click()
 assert.equal(other.d.querySelector('[name=classX]').value,'2020')
})
test('automatic company-board discovery waits a full day after each search',async t=>{
 const {w,d}=boot()
 t.after(()=>w.close())
 await until(()=>d.querySelector('#f'))
 assert.equal(w.eval('autoSearchDue(0, 0)'),true)
 assert.equal(w.eval('autoSearchDue(1000, 1000 + 86400000 - 1)'),false)
 assert.equal(w.eval('autoSearchDue(1000, 1000 + 86400000)'),true)
})
test('application deadline is saved with the job and appears in reminders',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await until(()=>d.querySelector('#f'))
 const pw='Deadline test only'
 for(const [name,value] of Object.entries({name:'QA User',email:'qa@example.org',pw,again:pw}))d.querySelector('[name='+name+']').value=value
 d.querySelector('#f').requestSubmit();await until(()=>d.querySelector('#profile'))
 d.querySelector('[name=roles]').value='Software Engineer'
 d.querySelector('#profile').requestSubmit();await until(()=>d.querySelector('.pilot'))
 d.querySelector('nav [data-a="go:2"]').click()
 d.querySelector('[data-a=job]').click();await until(()=>d.querySelector('#box[open] [name=deadline]'))
 const form=d.querySelector('#box form')
 form.elements.company.value='Example Labs';form.elements.role.value='Software Engineer';form.elements.deadline.value='2027-01-15'
 form.requestSubmit();await until(()=>!d.querySelector('#box').open)
 d.querySelector('[data-a=reminders]').click()
 assert.match(d.querySelector('#box').textContent,/2027-01-15 · Application deadline · Example Labs · Software Engineer/)
})
test('approved role goes through the dashboard bridge and syncs a receipt',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await until(()=>d.querySelector('#f'))
 d.documentElement.dataset.hpInstalled='0.8'
 let batch=[]
 d.addEventListener('hp-batch',()=>{
  const {id,cmd,items}=JSON.parse(d.documentElement.dataset.hpBatch)
  if(cmd==='start')batch=items.map(x=>({...x,state:'queued'}))
  d.documentElement.dataset.hpBatchReply=JSON.stringify({id,response:{ok:true,items:batch,used:0}})
  d.dispatchEvent(new w.Event('hp-batch-result'))
 })
 w.fetch=async(url,options)=>({ok:true,json:async()=>JSON.parse(options.body).slug==='ion'?[{text:'Software Engineer',categories:{location:'Pune'},descriptionPlain:'Java',salaryRange:{currency:'INR',interval:'year',min:1400000},applyUrl:'https://jobs.lever.co/ion/abc/apply'}]:[]})
 const pw='Demo test harness only'
 for(const [name,value] of Object.entries({name:'Test User',email:'qa@example.org',pw,again:pw}))d.querySelector('[name='+name+']').value=value
 d.querySelector('#f').requestSubmit();await until(()=>d.querySelector('#profile'))
 d.querySelector('[name=skills]').value='Java'
 d.querySelector('#profile').requestSubmit()
 await until(()=>d.querySelector('.opportunity'))
 d.querySelector('[data-a="go:8"]').click()
 const choice=d.querySelector('[name=choice]');assert.ok(choice);choice.checked=true
 const limit=d.querySelector('[name=limit]');limit.value='1'
 const file=d.querySelector('#batchCV')
 Object.defineProperty(file,'files',{value:[new w.File(['%PDF'],'sample.pdf')]})
 const reload=d.querySelector('[data-a=reloadJobs]')
 reload.click()
 assert.ok(reload.disabled)
 assert.match(d.querySelector('#matchStatus').textContent,/Checking/)
 await until(()=>!reload.disabled)
 assert.equal(d.querySelector('#batchCV'),file)
 assert.equal(d.querySelector('[name=limit]').value,'1')
 assert.equal(d.querySelector('[name=choice]').checked,true)
 assert.match(d.querySelector('#matchStatus').textContent,/1 available for the queue/)
 assert.match(d.querySelector('#syncStatus').textContent,/Chrome responded/)
 d.querySelector('#batchForm').requestSubmit()
 await until(()=>d.querySelector('#batchProgress').textContent.includes('queued'))
 assert.equal(batch.length,1)
 batch[0]={...batch[0],state:'receipt',started:Date.now(),reason:'Confirmed',receipt:'REF12345'}
 d.querySelector('[data-a=checkBatch]').click()
 await until(()=>d.querySelector('#batchProgress').textContent.includes('confirmed'))
 d.querySelector('[data-a="go:2"]').click()
 assert.match(d.querySelector('#list').textContent,/Software Engineer/)
})
test('Extract resume opens the file picker without pairing, separate from resuming a paused application',async t=>{
 const {w,d}=boot()
 t.after(async()=>{await w.flushVault();w.close()})
 await until(()=>d.querySelector('#f'))
 const pw='Private test passphrase'
 for(const [name,value] of Object.entries({name:'Test User',email:'qa@example.org',pw,again:pw}))d.querySelector('[name='+name+']').value=value
 d.querySelector('#f').requestSubmit()
 await until(()=>d.querySelector('#profile'))
 const extract=Array.from(d.querySelectorAll('button')).find(b=>b.textContent==='Extract resume')
 extract.click()
 const file=d.querySelector('#box[open] input[type=file]')
 assert.ok(file,d.querySelector('#toast').textContent)
 assert.equal(file.accept,'.pdf,.docx,.txt')
 const form=d.querySelector('#box form')
 form.elements.text.value='Sample Candidate\nJava Python SQL\nuser@example.org'
 form.requestSubmit()
 await until(()=>d.querySelector('[name=use_email]'))
 assert.equal(d.querySelector('[name=use_email]').checked,false)
 assert.equal(d.querySelector('#profile [name=email]').value,'qa@example.org')
 d.querySelector('[name=use_email]').click()
 d.querySelector('[name=use_skills]').click()
 d.querySelector('#box form').requestSubmit()
 await until(()=>!d.getElementById('box').open)
 assert.equal(d.querySelector('#profile [name=name]').value,'Test User')
 assert.equal(d.querySelector('#profile [name=email]').value,'user@example.org')
 assert.match(d.querySelector('#profile [name=skills]').value,/Java/)
 const div=d.createElement('div')
 div.innerHTML=w.attemptPanel({id:'expired',attempt:{state:'paused',resume:'token',until:Date.now()+60000}})
 d.body.append(div)
 div.querySelector('button').click()
 assert.match(d.querySelector('#toast').textContent,/Session expired/)
 assert.ok(!d.querySelector('#box').open)
})
test('Autopilot preview sends nothing, then one run selects and dispatches a bounded batch',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await until(()=>d.querySelector('#f'))
 d.documentElement.dataset.hpInstalled='0.8'
 let batch=[],starts=0
 d.addEventListener('hp-batch',()=>{
  const {id,cmd,items}=JSON.parse(d.documentElement.dataset.hpBatch)
  if(cmd==='start'&&starts++===0){d.documentElement.dataset.hpBatchReply=JSON.stringify({id,response:{error:'Pair this profile first.'}});d.dispatchEvent(new w.Event('hp-batch-result'));return}
  if(cmd==='start'){batch=items.map(x=>({...x,state:'queued'}))}
  d.documentElement.dataset.hpBatchReply=JSON.stringify({id,response:{ok:true,items:batch,used:0}})
  d.dispatchEvent(new w.Event('hp-batch-result'))
 })
 w.fetch=async(url,options)=>({ok:true,json:async()=>JSON.parse(options.body).slug==='ion'?['Pune','Remote, United Kingdom'].map((location,i)=>({text:'Software Engineer',categories:{location,commitment:'Full-time'},descriptionPlain:'Java',applyUrl:'https://jobs.lever.co/ion/abc'+i+'/apply'})):[]})
 const pw='Synthetic test only'
 for(const [name,value] of Object.entries({name:'Test User',email:'qa@example.org',pw,again:pw}))d.querySelector('[name='+name+']').value=value
 d.querySelector('#f').requestSubmit();await until(()=>d.querySelector('#profile'))
 d.querySelector('[name=skills]').value='Java'
 d.querySelector('#profile').requestSubmit()
 await until(()=>d.querySelector('.opportunity'))
 d.querySelector('[data-a="go:8"]').click()
 await until(()=>!d.querySelector('[data-a=planBatch]').disabled)
 const click=k=>d.querySelector('[data-a='+k+']').click()
 click('planBatch')
 assert.match(d.querySelector('#pilotResult').textContent,/Salary unverified/)
 d.querySelector('#pilotUnknown').click()
 click('planBatch')
 assert.equal(d.querySelectorAll('[name=choice]:checked').length,1)
 assert.equal(starts,0)
 click('clearBatch')
 assert.equal(d.querySelectorAll('[name=choice]:checked').length,0)
 Object.defineProperty(d.querySelector('#batchCV'),'files',{value:[new w.File(['%PDF-1.4'],'resume.pdf')]})
 click('startPilot')
 await until(()=>d.querySelector('#approvalNotice').textContent.includes('rejected'))
 await w.flushVault()
 await w.syncBatch()
 assert.match(d.querySelector('#queueNotice').textContent,/before dispatch/)
 assert.equal(batch.length,0)
 w.confirm=()=>true
 d.dispatchEvent(new w.CustomEvent('hirepilot-copy',{detail:120}))
 assert.equal(JSON.parse(d.documentElement.dataset.hp).email,'qa@example.org')
 delete d.documentElement.dataset.hp
 click('startPilot')
 await until(()=>d.querySelector('#batchProgress').textContent.includes('queued'))
 assert.equal(starts,2);assert.equal(batch.length,1)
 assert.equal(batch[0].url,'https://jobs.lever.co/ion/abc0/apply')
})
test('dashboard pairs through actual content bridge without a job submission',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await until(()=>d.querySelector('#f'))
 const pw='Synthetic test only'
 for(const [name,value] of Object.entries({name:'Test User',email:'qa@example.org',pw,again:pw}))d.querySelector('[name='+name+']').value=value
 d.querySelector('#f').requestSubmit();await until(()=>d.querySelector('#profile'))
 let paired=false, commands=[]
 w.chrome={runtime:{sendMessage:async m=>{
  commands.push(m.cmd)
  if(m.cmd==='pair')paired=m.profile.email===m.email&&m.profile.name==='Test User'
  return {paired,reason:'No saved pairing.',until:Date.now()+7200000,items:[],used:0}
 }}}
 w.eval(fs.readFileSync('extension/bridge.js','utf8'))
 w.confirm=()=>false
 d.querySelector('[data-a="go:8"]').click()
 const click=()=>d.querySelector('[data-a=connectProfile]').click()
 await until(()=>d.querySelector('#pairState').textContent.includes('No saved'))
 click();await until(()=>d.querySelector('#queueNotice').textContent.includes('cancelled'))
 assert.equal(paired,false)
 w.confirm=()=>true
 click();await until(()=>d.querySelector('#pairState').textContent.includes('Paired until'))
 assert.equal(commands.includes('start'),false)
})
