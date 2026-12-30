const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom')
const src=file=>fs.readFileSync((process.env.HP_TEST_EXTENSION||'extension')+'/'+file,'utf8')
test('extension integration: pairing through receipt, attachment, duplicate and expiry',async t=>{
 const origin='https://hirepilot-workspace-rc27.appreciativesycamore512.chatgpt.site'
 const dashboard=new JSDOM('<input id=batchCV type=file>',{url:origin,runScripts:'outside-only'}).window
 const url='https://jobs.lever.co/mock/123/apply'
 const form=new JSDOM('<form method=post enctype="multipart/form-data"><input name=name><input type=email name=email><input type=file name=resume aria-label=Resume><button type=submit>Submit application</button></form>',{url,runScripts:'outside-only'}).window
 t.after(()=>{form.close();dashboard.close()})
 let sent=0, prompts=0
 const profile={email:'test@example.org',name:'Test User'}
 form.HTMLElement.prototype.checkVisibility=()=>true
 form.HTMLElement.prototype.getBoundingClientRect=()=>({width:150,height:30})
 Object.defineProperty(form.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
 form.DataTransfer=class{files=[];items={add:f=>this.files.push(f)}}
 const upload=form.document.querySelector('[type=file]')
 Object.defineProperty(upload,'files',{value:[],writable:true})
 form.document.querySelector('form').onsubmit=e=>{
  e.preventDefault()
  if(e.target.elements.email.value===profile.email&&e.target.elements.name.value===profile.name&&upload.files[0]?.size===8)sent++
  form.document.body.innerHTML='<main>Your application was received. Application ID: QA-12345</main>'
 }
 const box=()=>{const data={};return {get:async()=>structuredClone(data),set:async x=>Object.assign(data,structuredClone(x))}}
 const handlers=[],chrome={storage:{session:box(),local:box()},alarms:{create(){},clear(){},onAlarm:{addListener(){}}},runtime:{onMessage:{addListener:h=>handlers.push(h)}},tabs:{create:async()=>({id:1}),get:async()=>({url,status:'complete'})},scripting:{executeScript:async({func,args})=>[{documentId:'test',result:form.eval('('+func.toString()+')')(...args)}]}}
 const context=vm.createContext({chrome,crypto,URL,TextEncoder,setTimeout,navigator:{locks:{request:(_,f)=>f()}},importScripts:(...files)=>files.forEach(f=>vm.runInContext(src(f),context))})
 vm.runInContext(src('background.js'),context)
 chrome.runtime.sendMessage=m=>new Promise((resolve,reject)=>{if(!handlers.some(h=>h(m,{origin,frameId:0},resolve)))reject(Error('No handler'))})
 dashboard.chrome=chrome;dashboard.confirm=()=>{prompts++;return true}
 dashboard.eval(src('bridge.js'))
 const d=dashboard.document
 Object.defineProperty(d.querySelector('input'),'files',{value:[{name:'test.pdf',size:8,arrayBuffer:async()=>new TextEncoder().encode('%PDF-1.4').buffer}]})
 dashboard.eval('const db={profile:'+JSON.stringify(profile)+'},jid=()=>crypto.randomUUID();'+fs.readFileSync('web/automation.js','utf8').split('function updateAttempts')[0]+';window.call=batchCall')
 const call=dashboard.call
 const batch={limit:3,items:[{id:crypto.randomUUID(),url,title:'Synthetic'}]}
 await assert.rejects(call('start',batch),/Pair this profile/)
 assert.equal(prompts,0)
 await call('pair',{profile})
 assert.equal((await call('pairStatus')).paired,true)
 await call('start',batch)
 assert.equal((await call('status')).items[0].state,'queued')
 await context.tick()
 const item=(await call('status')).items[0]
 assert.equal(item.state,'receipt',JSON.stringify(item));assert.equal(item.receipt,'QA-12345')
 assert.equal(sent,1)
 await call('start',batch);await context.tick()
 assert.match((await call('status')).items[0].reason,/Existing attempt/)
 assert.equal(sent,1)
 await chrome.storage.session.set({expires:1})
 await assert.rejects(call('start',batch),/Pair this profile/)
 assert.equal(sent,1)
})
