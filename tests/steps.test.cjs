const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {JSDOM}=require('jsdom')
const target='https://jobs.lever.co/example/123/apply'
const next='<button type="button">Next</button>',final='<button type="submit">Submit application</button>'
const start='<input name=name><input name=email>'
function setup(t,steps){
 const dom=new JSDOM('<form method=post></form>',{url:target,runScripts:'outside-only'})
 t.after(()=>dom.window.close())
 const w=dom.window,f=w.document.forms[0]
 w.HTMLElement.prototype.checkVisibility=function(){return !this.hidden}
 w.HTMLElement.prototype.getBoundingClientRect=()=>({width:100,height:20})
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
 let position=0,submits=0,listener,href=target
 f.innerHTML=steps[0]
 f.onclick=e=>{if(e.target.type==='button'&&position+1<steps.length)f.innerHTML=steps[++position]}
 f.onsubmit=e=>{e.preventDefault();submits++}
 const store={pairedOrigin:'http://127.0.0.1:9031',p:{name:'QA User',email:'test@example.org',phone:'1234567890',city:'Pune'},expires:Date.now()+600000}
 const storage={get:()=>structuredClone(store),set:v=>Object.assign(store,structuredClone(v)),remove:key=>delete store[key]}
 const chrome={storage:{local:storage,session:storage},runtime:{onMessage:{addListener(fn){listener=fn}}},
 tabs:{create:()=>({id:3}),get:()=>({status:'complete',url:href})},
 scripting:{executeScript:({target,func,args})=>{
 if(position>0&&func.name==='attempt'&&href===target)assert.deepEqual(Array.from(target.documentIds),['doc'])
 return [{documentId:'doc',result:w.eval('('+func.toString()+')')(...structuredClone(args))}]
 }}}
 const ctx=vm.createContext({chrome,URL,crypto,TextEncoder,setTimeout:cb=>cb(),navigator:{locks:{request:(k,fn)=>fn()}},importScripts(){}})
 for(const file of ['action','receipt','background'])vm.runInContext(fs.readFileSync('extension/'+file+'.js','utf8'),ctx)
 const send=resume=>new Promise(done=>listener({task:'apply',url:target,resume},{origin:'http://127.0.0.1:9031',frameId:0},done))
 return {send,f,store,advancePage:()=>{href=target+'?step=2';dom.reconfigure({url:href})},submits:()=>submits,position:()=>position,redirect:()=>href=target+'?different'}
}
test('three recognized steps submit once, without claiming success',async t=>{
 const h=setup(t,[start+next,'<input name=phone>'+next,'<input aria-label="Current city">'+final])
 const r=await h.send()
 assert.equal(r.state,'attempted');assert.equal(r.step,3);assert.equal(r.fields.length,4)
 assert.equal(h.submits(),1);assert.equal((await h.send()).state,'unknown');assert.equal(h.submits(),1)
})
test('unknown question pauses, manual advance resumes with final review, token cannot replay',async t=>{
 const h=setup(t,[start+'<textarea required aria-label="Why here?"></textarea>'+next,'<input name=phone>'+final])
 const r=await h.send()
 assert.equal(r.state,'paused');assert.equal(h.position(),0)
 h.f.querySelector('textarea').value='My own answer'
 h.f.querySelector('button').click()
 const result=await h.send(r.resume)
 assert.equal(result.state,'review');assert.equal(h.f.elements.phone.value,'1234567890')
 assert.equal((await h.send(r.resume)).state,'stopped');assert.equal(h.submits(),0)
})
test('unresponsive next button pauses without a second click',async t=>{
 const h=setup(t,[start+next]);let clicks=0
 h.f.addEventListener('click',()=>clicks++)
 const r=await h.send();assert.equal(r.state,'paused')
 assert.equal((await h.send(r.resume)).state,'paused');assert.equal(clicks,1)
})
test('changed URL prevents resume',async t=>{
 const h=setup(t,[start+'<input type=checkbox>'+next]);const r=await h.send()
 h.redirect();assert.equal((await h.send(r.resume)).state,'stopped');assert.equal(h.submits(),0)
})
test('repeated field layout cannot loop',async t=>{
 const h=setup(t,[start+next,start+next,start+final])
 assert.equal((await h.send()).state,'review');assert.equal(h.position(),1);assert.equal(h.submits(),0)
})
test('pairing expiry blocks resume',async t=>{
 const h=setup(t,[start+'<input type=checkbox>'+next]);const r=await h.send()
 h.store.expires=1;assert.equal((await h.send(r.resume)).state,'stopped')
})
test('only the next numeric step on the same posting can resume across pages',async t=>{
 const h=setup(t,[start+'<input type=checkbox>'+next,'<input name=phone>'+final])
 const r=await h.send()
 assert.equal(r.state,'paused')
 h.f.querySelector('button').click();h.advancePage()
 const result=await h.send(r.resume)
 assert.equal(result.state,'review')
 assert.equal(h.f.elements.phone.value,'1234567890');assert.equal(h.submits(),0)
})
