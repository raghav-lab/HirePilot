const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {JSDOM}=require('jsdom')
const target='https://jobs.lever.co/example/123/apply'
function form(extra=''){
 const dom=new JSDOM('<form method="post"><input name=name><input type=email name=email>'+extra+'<button type=submit>Submit application</button></form>',{url:target,runScripts:'outside-only'})
 const w=dom.window,d=w.document
 w.HTMLElement.prototype.checkVisibility=function(){return !this.hidden}
 w.HTMLElement.prototype.getBoundingClientRect=()=>({width:90,height:25})
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
 let count=0
 d.querySelector('form').onsubmit=e=>{e.preventDefault();count++}
 const attempt=w.eval('('+fs.readFileSync('extension/action.js','utf8')+')')
 return {d,run:(values={},url=target)=>attempt({name:'QA User',email:'qa@example.org',...values},url),count:()=>count}
}
test('simple form submits once and remains unconfirmed',()=>{
 const f=form()
 assert.equal(f.run().state,'attempted')
 assert.equal(f.run().state,'review')
 assert.equal(f.count(),1)
})
test('graduate form fills repeated identifiers and exact options and leaves unanswered questions',()=>{
 const f=form('<input aria-label="Name✱"><input aria-label="Email✱"><input aria-label="Year of Passing – Class X"><input aria-label="Graduation/B.Tech CGPA (out of 10)"><select aria-label="University Name"><option value="">Choose</option><option value="3">National Institute of Technology Kurukshetra</option></select><textarea aria-label="Describe your project details (If not applicable, fill NA)"></textarea><textarea aria-label="Why ION?"></textarea><input aria-label="Gender">')
 const r=f.run({classX:'2020',college:'National Institute of Technology Kurukshetra',projects:'Test project'})
 assert.deepEqual([...f.d.querySelectorAll('input')].map(x=>x.value),['QA User','qa@example.org','QA User','qa@example.org','2020','',''])
 assert.equal(f.d.querySelector('select').value,'3')
 assert.equal(f.d.querySelector('textarea').value,'Test project')
 assert.equal(r.state,'review');assert.equal(f.count(),0)
 assert.ok(r.issues.includes('why ion'))
})
test('do not overwrite existing answers or fill hidden fields',()=>{
 const f=form('<input aria-label="City" value="Existing"><input hidden name=email><input type="hidden" name="name">')
 f.run();assert.equal(f.count(),0)
 assert.equal(f.d.querySelector('[aria-label=City]').value,'Existing')
 assert.equal(f.d.querySelector('[hidden]').value,'')
 assert.equal(f.d.querySelector('input[type=hidden]').value,'')
})
for(const item of ['<iframe></iframe>','<div>I agree to the terms</div>','<input type=checkbox>','<input type=file aria-label=Resume>','<input type=password>','<input aria-label="Gender">','<button type=submit>Next</button>','<div data-sitekey="verify"></div>','<select aria-label="University Name"><option value="">Choose</option><option>Other</option></select>']){
 test('manual review for '+item,()=>{const f=form(item);assert.equal(f.run({college:'College'}).state,'review');assert.equal(f.count(),0)})
}
test('refuse a mismatched page or foreign form destination before filling',()=>{
 const f=form();f.run({},target+'?new');assert.equal(f.d.querySelector('input').value,'')
 f.d.forms[0].action='https://other.example.org/';f.run();assert.equal(f.d.querySelector('input').value,'')
})
test('persist duplicate guard across worker restarts and canonicalize apply URLs',async()=>{
 const store={}
 function start(){
 const context=vm.createContext({crypto,TextEncoder,importScripts(){},navigator:{locks:{request:(k,fn)=>fn()}},chrome:{runtime:{onMessage:{addListener(){}}},storage:{local:{get:()=>store,set:v=>Object.assign(store,v)}}}})
 vm.runInContext(fs.readFileSync('extension/background.js','utf8'),context)
 return context.claim
 }
 assert.equal(await start()(new URL(target),'qa@example.org'),true)
 assert.equal(await start()(new URL('https://jobs.lever.co/example/123?source=test'),'qa@example.org'),false)
 assert.ok(!JSON.stringify(store).includes('qa@example.org'))
})
test('missing skills cannot produce an unearned score and clicks never count as applications',()=>{
 const box=vm.createContext({TextEncoder,today:()=> '2026-12-28',assert})
 vm.runInContext(fs.readFileSync('web/core.js','utf8')+'\n'+fs.readFileSync('web/workflow.js','utf8')+`
 const p={...empty().profile,skills:'Java'}, j={role:'Developer',location:'Pune',type:'Full-time',desc:'',status:'Applied',notes:'attempt',applied:'2026-12-27',attempt:{state:'attempted'}}
 assert.equal(evaluate(j,p).score,null)
 assert.equal(evaluate({...j,desc:'Java'},p).score,90)
 assert.equal(applied(j),false)
 assert.throws(()=>confirmJob(j,'','2026-12-27'))
 assert.throws(()=>confirmJob(j,'Ref','2026-12-29'))
 confirmJob(j,'QA reference','2026-12-27')
 assert.equal(applied(j),true)
 `,box)
})
test('receipt requires explicit success, ID and same job, without a remaining form',()=>{
 const receipt=fs.readFileSync('extension/receipt.js','utf8')
 const check=(url,text,active=false)=>vm.runInNewContext('('+receipt+')(target)',{URL,location:new URL(url),target,document:{querySelector:()=>active,querySelectorAll:()=>[{checkVisibility:()=>true,innerText:text}]}})
 const text='We received your application. Application ID: TEST-123'
 const same='https://jobs.lever.co/example/123/thanks'
 assert.equal(check(same,text),'TEST-123')
 assert.equal(check(same,'Application submitted successfully'),null)
 assert.equal(check(same,'Application ID: TEST-123'),null)
 assert.equal(check(same,text,true),null)
 assert.equal(check(same.replace('123','456'),text),null)
 assert.equal(check(same.replace('lever.co','example.org'),text),null)
})
test('a wrapping label excludes option text when matching the city',async()=>{
 const f=form('<label>Current city<select required><option value="">Choose</option><option value="pn">Pune</option></select></label>')
 await f.run({city:'Pune'})
 assert.equal(f.d.querySelector('select').value,'pn')
 assert.equal(f.count(),1)
})
test('multipart PDF is attached exactly once and never counts as confirmation',()=>{
 const f=form('<input type=file aria-label="Resume" name="cv">')
 const w=f.d.defaultView,input=f.d.querySelector('[type=file]')
 f.d.forms[0].enctype='multipart/form-data'
 w.DataTransfer=class{files=[];items={add:x=>this.files.push(x)}}
 Object.defineProperty(input,'files',{value:[],writable:true})
 const attempt=w.eval('('+fs.readFileSync('extension/action.js','utf8')+')')
 const r=attempt({name:'Test User',email:'qa@example.org'},target,w.btoa('%PDF-1.7'))
 assert.equal(r.state,'attempted');assert.equal(f.count(),1)
 assert.equal(input.files.length,1);assert.equal(input.files[0].type,'application/pdf')
})
