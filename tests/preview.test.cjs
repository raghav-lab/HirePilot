const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {JSDOM}=require('jsdom')
const target='https://jobs.lever.co/ion/fixture/apply'
function setup(html){
 const dom=new JSDOM(html,{url:target,runScripts:'outside-only'})
 const w=dom.window,d=w.document
 w.HTMLElement.prototype.checkVisibility=function(){return !this.hidden}
 w.HTMLElement.prototype.getBoundingClientRect=()=>({width:100,height:24})
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
 let clicks=0,submits=0
 d.addEventListener('click',()=>clicks++)
 for(const form of d.forms)form.addEventListener('submit',e=>{e.preventDefault();submits++})
 const attempt=w.eval('('+fs.readFileSync('extension/action.js','utf8')+')')
 return {dom,w,d,attempt,clicks:()=>clicks,submits:()=>submits}
}
test('read-only preview inventories native and custom controls without changing or submitting',t=>{
 const f=setup(`<!doctype html><form method="post" enctype="multipart/form-data">
  <label>Full name <input name="name" value="existing private value" required autocomplete="name"></label>
  <label>Graduation year <select required><option value="">Choose</option><option value="2027">2027</option></select></label>
  <label>Resume <input type="file" accept=".pdf" multiple></label>
  <textarea aria-label="Why do you want this role?" required></textarea>
  <div role="combobox" aria-label="Country" aria-required="true"></div>
  <div data-sitekey="public-fixture"></div><p>Please certify that the information is accurate.</p>
  <button type="button">Continue</button><button type="submit">Submit application</button>
 </form>`)
 t.after(()=>f.dom.window.close())
 const before=f.d.querySelector('input[name=name]').value
 const result=f.attempt({},target,'','preview')
 assert.equal(result.state,'preview')
 assert.equal(result.forms,1)
 assert.equal(result.nextSteps,1)
 assert.equal(result.hasCaptcha,true)
 assert.equal(result.declaration,true)
 assert.ok(result.controls.some(x=>x.label==='Graduation year'&&x.type==='select-one'&&x.options.includes('2027')))
 assert.ok(result.controls.some(x=>x.type==='file'&&x.accept==='.pdf'&&x.multiple))
 assert.ok(result.controls.some(x=>x.label==='Country'&&x.type==='combobox'&&x.required))
 assert.ok(!JSON.stringify(result).includes('existing private value'))
 assert.equal(f.d.querySelector('input[name=name]').value,before)
 assert.equal(f.clicks(),0)
 assert.equal(f.submits(),0)
})
test('preview refuses a page that navigated after the popup opened',t=>{
 const f=setup('<form><label>Email <input type=email name=email></label></form>')
 t.after(()=>f.dom.window.close())
 const result=f.attempt({},target+'?changed','','preview')
 assert.equal(result.state,'review')
 assert.match(result.reason,/Page changed/)
 assert.equal(f.clicks(),0)
 assert.equal(f.submits(),0)
})
