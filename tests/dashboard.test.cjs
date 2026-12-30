const {JSDOM}=require('jsdom')
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
async function until(fn){
 for(let i=0;i<300;i++){if(fn())return;await new Promise(ok=>setTimeout(ok,30))}
 throw Error('UI condition timed out: '+fn)
}
function boot(cipher,url='https://workspace.example.org/',session=null){
 const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{runScripts:'outside-only',url,pretendToBeVisual:true})
 const w=dom.window,d=w.document
 Object.defineProperty(w,'crypto',{value:crypto})
 if(cipher)w.localStorage.setItem('hirepilot-v1',cipher)
 Object.assign(w,{TextEncoder,TextDecoder,structuredClone,scrollTo(){},alert:m=>{throw Error(m)},fetch:async target=>target==='/api/session'&&session?({ok:true,headers:{get:()=> 'application/json'},json:async()=>session}):({ok:true,json:async()=>[]})})
 const NativeFormData=w.FormData
 w.FormData=class extends NativeFormData{
  constructor(form){super(form);for(const input of form?.querySelectorAll('input[type=file][name]')||[])if(input.files?.length){this.delete(input.name);for(const file of input.files)this.append(input.name,file,file.name)}}
 }
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
 w.HTMLDialogElement.prototype.close=function(){this.open=false}
 w.eval(Array.from(d.scripts,n=>fs.readFileSync('web/'+n.getAttribute('src'),'utf8')).join('\n;\n')+'\n;window.flushVault=()=>saveQueue;window.inspectDB=()=>db;window.inspectSlot=()=>slot;window.followAudit=r=>followTarget(r,db);window.setTestConnection=x=>connected=x')
 return {w,d}
}
test('remote Google accounts get separate encrypted browser vault namespaces',async t=>{
 const one='2f5a44c0-cb2a-4e1e-963d-d8886d701e2a',two='5d47bd31-9cf4-428d-9bc4-21d2b63d6980'
 const first=boot(undefined,'https://remote.example.org/',{accounts:true,signedIn:true,accountId:one})
 t.after(()=>first.w.close())
 await until(()=>first.d.querySelector('#f'))
 assert.equal(first.w.inspectSlot(),'hirepilot-v1:account:'+one)
 const second=boot(undefined,'https://remote.example.org/',{accounts:true,signedIn:true,accountId:two})
 t.after(()=>second.w.close())
 await until(()=>second.d.querySelector('#f'))
 assert.equal(second.w.inspectSlot(),'hirepilot-v1:account:'+two)
 assert.notEqual(first.w.inspectSlot(),second.w.inspectSlot())
 const signedOut=boot(undefined,'https://remote.example.org/',{accounts:true,signedIn:false,accountId:null})
 t.after(()=>signedOut.w.close())
 await until(()=>signedOut.d.querySelector('a[href="/auth/login"]'))
 assert.match(signedOut.d.body.textContent,/Sign in or create your account with Google/)
})
async function createWorkspace(d,pw='Synthetic UI audit password'){
 await until(()=>d.querySelector('#f'))
 for(const [name,value] of Object.entries({name:'QA User',email:'qa@example.org',pw,again:pw}))d.querySelector('[name='+name+']').value=value
 d.querySelector('#f').requestSubmit()
 await until(()=>d.querySelector('#profile'))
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
test('Discover toolbar actions open, update, and close their expected dialogs',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 d.querySelector('nav [data-a="go:1"]').click()
 d.querySelector('[data-a=scan]').click();await until(()=>d.querySelector('#boardPicker'))
 assert.equal(d.querySelectorAll('#boardPicker input[type=checkbox]').length,107)
 d.querySelector('#boardSearch').value='Drivetrain';d.querySelector('#boardSearch').dispatchEvent(new w.Event('input'))
 assert.equal([...d.querySelectorAll('#boardPicker label')].filter(x=>!x.hidden).length,1)
 d.querySelector('#boardAll').click();assert.equal(d.querySelectorAll('#boardPicker input:checked').length,107)
 d.querySelector('#boardNone').click();assert.equal(d.querySelectorAll('#boardPicker input:checked').length,0)
 d.querySelector('[data-a=close]').click()
 d.querySelector('[data-a=import]').click();await until(()=>d.querySelector('#box[open] input[type=file]'))
 assert.equal(d.querySelector('#box input[type=file]').accept,'.csv,.xlsx')
 d.querySelector('[data-a=close]').click()
 d.querySelector('[data-a=feed]').click();await until(()=>d.querySelector('#box[open] [name=slug]'))
 assert.equal(d.querySelector('#box select[name=provider]').options.length,3)
 d.querySelector('[name=slug]').value='ion'
 d.querySelector('[data-a=pin]').click();await until(()=>d.querySelector('#box').textContent.includes('Saved searches'))
 assert.match(d.querySelector('#box').textContent,/ion · lever/)
 d.querySelector('[data-a=auto]').click();await until(()=>d.querySelector('[data-a=auto]').textContent.includes('Pause hourly checks'))
 d.querySelector('[data-a=refresh]').click();await until(()=>d.querySelector('#box').textContent.includes('0 new jobs'))
 Array.from(d.querySelectorAll('#box [data-a]')).find(b=>b.dataset.a==='fetch:0').click();await until(()=>d.querySelector('#box[open] [name=slug]'))
 assert.equal(d.querySelector('[name=slug]').value,'ion')
 d.querySelector('[data-a=close]').click()
 d.querySelector('[data-a=saved]').click();await until(()=>[...d.querySelectorAll('#box [data-a]')].some(b=>b.dataset.a==='unpin:0'))
 Array.from(d.querySelectorAll('#box [data-a]')).find(b=>b.dataset.a==='unpin:0').click();assert.match(d.querySelector('#box').textContent,/New search/)
 w.confirm=()=>false
 d.querySelector('[data-a=close]').click()
 d.querySelector('[data-a=export]').click()
 assert.ok(!d.querySelector('#box').open)
})
test('contact import, manual contact editing, opt-out, and Gmail setup stay in the workspace',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 d.querySelector('nav [data-a="go:4"]').click()
 d.querySelector('[data-a=contacts]').click();await until(()=>d.querySelector('#box[open] input[type=file]'))
 assert.equal(d.querySelector('#box input[type=file]').multiple,true)
 d.querySelector('[data-a=close]').click()
 d.querySelector('[data-a=person]').click();await until(()=>d.querySelector('#box[open] [name=email]'))
 const add=d.querySelector('#box form')
 add.elements.company.value='Acme Labs';add.elements.email.value='recruiting@acmelabs.example';add.elements.name.value='Synthetic Recruiter'
 add.requestSubmit();await until(()=>d.querySelector('#contacts').textContent.includes('Acme Labs'))
 const contact=d.querySelector('#contacts [data-a^="person:"]');assert.ok(contact)
 contact.click();await until(()=>d.querySelector('#box[open] [name=state]'))
 d.querySelector('#box [name=state]').value='Opted out';d.querySelector('#box form').requestSubmit()
 await until(()=>!d.querySelector('#box').open)
 assert.equal(w.inspectDB().contacts[0].state,'Opted out',d.querySelector('#toast').textContent)
 assert.match(d.querySelector('#contacts').textContent,/Opted out/)
 d.querySelector('[data-a=google]').click();await until(()=>d.querySelector('#box[open] [name=client]'))
 assert.match(d.querySelector('#box').textContent,/Never enter a password or client secret/)
 assert.match(d.querySelector('#box').textContent,/send one email only after you review/)
 d.querySelector('[data-a=close]').click()
 d.querySelector('nav [data-a="go:5"]').click()
 assert.match(d.querySelector('header strong').textContent,/Outreach/)
})
test('job and recruiter CSV imports pass through preview and save confirmation',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 const attach=(input,name,content)=>Object.defineProperty(input,'files',{configurable:true,value:[new w.File([content],name,{type:'text/csv'})]})
 d.querySelector('nav [data-a="go:1"]').click();d.querySelector('[data-a=import]').click();await until(()=>d.querySelector('#box[open] input[type=file][name=file]'))
 attach(d.querySelector('#box input[type=file]'),'roles.csv','Company,Role,Location,Salary,URL,Status,Description\nCSV Labs,Software Engineer,Pune,12,https://csvlabs.example/roles/engineer,Saved,Java Python')
 d.querySelector('#box form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>d.querySelector('#box[open]').textContent.includes('Check import')||d.querySelector('#err')?.textContent);assert.equal(d.querySelector('#err').textContent,'')
 d.querySelector('#box form').requestSubmit();await until(()=>d.querySelector('#list').textContent.includes('CSV Labs'))
 d.querySelector('nav [data-a="go:4"]').click();d.querySelector('[data-a=contacts]').click();await until(()=>d.querySelector('#box[open] input[type=file][name=files]'))
 attach(d.querySelector('#box input[type=file]'),'recruiters.csv','Company,Email,Name,Source\nCSV Labs,recruiting@csvlabs.example,QA Recruiter,Public hiring page')
 d.querySelector('#box form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>d.querySelector('#box[open]').textContent.includes('Review import'))
 d.querySelector('#box form').requestSubmit();await until(()=>d.querySelector('header strong').textContent==='Outreach'&&w.inspectDB().contacts.some(c=>c.email==='recruiting@csvlabs.example'))
 assert.equal(w.inspectDB().contacts[0].email,'recruiting@csvlabs.example')
 assert.equal((w.inspectDB().outbox||[]).length,0,'imports do not send email')
})
test('job and contact templates and confirmed CSV export download the expected data',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 const blobs=new Map(),links=[];let serial=0
 w.URL.createObjectURL=blob=>{const url='blob:synthetic-'+(++serial);blobs.set(url,blob);return url}
 w.URL.revokeObjectURL=()=>{}
 w.HTMLAnchorElement.prototype.click=function(){links.push({url:this.href,name:this.download})}
 d.querySelector('nav [data-a="go:1"]').click()
 d.querySelector('[data-a=job]').click();await until(()=>d.querySelector('#box[open] [name=company]'))
 const job=d.querySelector('#box form');job.elements.company.value='Template Labs';job.elements.role.value='Software Engineer';job.requestSubmit()
 await until(()=>d.querySelector('#list').textContent.includes('Template Labs'))
 d.querySelector('[data-a=import]').click();await until(()=>d.querySelector('#box[open] [data-a="template:jobs"]'))
 d.querySelector('[data-a="template:jobs"]').click();await until(()=>links.some(x=>x.name==='jobs.csv'))
 assert.match(await blobs.get(links.at(-1).url).text(),/^Company,Role,Location/)
 d.querySelector('[data-a=close]').click()
 d.querySelector('nav [data-a="go:4"]').click();d.querySelector('[data-a=contacts]').click();await until(()=>d.querySelector('#box[open] [data-a="template:contacts"]'))
 d.querySelector('[data-a="template:contacts"]').click();await until(()=>links.some(x=>x.name==='contacts.csv'))
 assert.match(await blobs.get(links.at(-1).url).text(),/^Company,Name,Email,Source,Notes/)
 d.querySelector('[data-a=close]').click()
 d.querySelector('nav [data-a="go:1"]').click();w.confirm=()=>true;d.querySelector('[data-a=export]').click()
 await until(()=>links.some(x=>x.name==='jobs.csv'&&x.url!==links[0].url))
 const exported=await blobs.get(links.at(-1).url).text()
 assert.match(exported,/"Template Labs","Software Engineer"/)
})
test('studio evidence, text download, print preview, and draft save work without submitting anything',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 d.querySelector('nav [data-a="go:6"]').click();await until(()=>d.querySelector('#profile'))
 d.querySelector('#profile [name=skills]').value='Java, Python'
 d.querySelector('#profile [name=intro]').value='Built a Java service for internal tooling.'
 d.querySelector('#profile [name=projects]').value='Created a Java service that reduced manual processing.'
 d.querySelector('#profile').requestSubmit();await until(()=>d.querySelector('.pilot'))
 d.querySelector('nav [data-a="go:1"]').click();d.querySelector('[data-a=job]').click();await until(()=>d.querySelector('#box[open] [name=company]'))
 const job=d.querySelector('#box form');job.elements.company.value='Studio Labs';job.elements.role.value='Software Engineer';job.elements.url.value='https://studiolabs.example/jobs/engineer';job.requestSubmit()
 await until(()=>d.querySelector('#list').textContent.includes('Studio Labs'))
 d.querySelector('#list [data-a^="job:"]').click();await until(()=>d.querySelector('#box[open] [data-a^="tailor:"]'))
 d.querySelector('#box [data-a^="tailor:"]').click();await until(()=>d.querySelector('#box[open] [name=resumeDraft]'))
 const blobs=new Map(),links=[];let serial=0
 w.URL.createObjectURL=blob=>{const url='blob:studio-'+(++serial);blobs.set(url,blob);return url};w.URL.revokeObjectURL=()=>{}
 w.HTMLAnchorElement.prototype.click=function(){links.push({url:this.href,name:this.download})}
 const form=d.querySelector('#box form');form.elements.question.value='Describe your Java service project.'
 d.querySelector('#box [data-a^="evidence:"]').click();await until(()=>form.elements.answer.value.includes('Java service'))
 const initial=form.elements.resumeDraft.value;assert.match(initial,/Studio Labs/)
 d.querySelector('[data-a=resumeText]').click();await until(()=>links.length===1)
 assert.equal(links[0].name,'resume.txt');assert.equal(await blobs.get(links[0].url).text(),initial)
 let printed='';w.print=()=>{printed=d.querySelector('#printableCV')?.textContent||''}
 d.querySelector('[data-a=printCV]').click();assert.equal(printed,initial);assert.equal(d.querySelector('#printableCV'),null)
 form.elements.answer.value='Reviewed synthetic answer.';form.requestSubmit();await until(()=>!d.querySelector('#box').open)
 assert.equal(w.inspectDB().jobs[0].answer,'Reviewed synthetic answer.')
 assert.equal((w.inspectDB().outbox||[]).length,0)
})
test('local AI compose and resume rewrite use the reviewable local draft endpoint',async t=>{
 const {w,d}=boot(undefined,'http://127.0.0.1:9031/');t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 d.querySelector('nav [data-a="go:1"]').click();d.querySelector('[data-a=job]').click();await until(()=>d.querySelector('#box[open] [name=company]'))
 const job=d.querySelector('#box form');job.elements.company.value='Local AI Labs';job.elements.role.value='Software Engineer';job.elements.desc.value='Java service';job.requestSubmit()
 await until(()=>d.querySelector('#list').textContent.includes('Local AI Labs'))
 d.querySelector('#list [data-a^="job:"]').click();await until(()=>d.querySelector('#box[open] [data-a^="tailor:"]'))
 d.querySelector('#box [data-a^="tailor:"]').click();await until(()=>d.querySelector('#box[open] [data-a^="compose:"]'))
 let calls=0
 w.fetch=async(url,options)=>{assert.equal(url,'/api/draft');const body=JSON.parse(options.body);assert.ok(['compose','rewrite'].includes(body.mode));calls++;return{ok:true,json:async()=>({text:calls===1?'Synthetic personalized draft.':'Synthetic tailored resume.'})}}
 const form=d.querySelector('#box form');form.elements.question.value='Tell me about your service.'
 d.querySelector('#box [data-a^="compose:"]').click();await until(()=>form.elements.answer.value==='Synthetic personalized draft.')
 d.querySelector('[data-a^="rewrite:"]').click();await until(()=>form.elements.resumeDraft.value==='Synthetic tailored resume.')
 assert.equal(calls,2)
 form.requestSubmit();await until(()=>!d.querySelector('#box').open)
 assert.equal(w.inspectDB().jobs[0].answer,'Synthetic personalized draft.')
 assert.equal(w.inspectDB().jobs[0].resumeDraft,'Synthetic tailored resume.')
 assert.equal((w.inspectDB().outbox||[]).length,0)
})
test('remember and forget PDF controls store only encrypted local bytes',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 const records=new Map();w.indexedDB={open(){const req={};setTimeout(()=>{let fresh=false;const database={createObjectStore(){fresh=true},transaction(){const tx={objectStore(){return{put(value,id){records.set(id,value);return{}},delete(id){records.delete(id);return{}},get(id){return{result:records.get(id)}}}}};setTimeout(()=>tx.oncomplete?.(),0);return tx},close(){}};req.result=database;if(fresh)req.onupgradeneeded?.();req.onsuccess?.()},0);return req}}
 d.querySelector('nav [data-a="go:8"]').click();await until(()=>d.querySelector('#batchForm'))
 const input=d.querySelector('#batchCV'),file=new File(['%PDF-1.4 synthetic resume private marker'],'synthetic.pdf',{type:'application/pdf'});let selectedFiles=[file]
 Object.defineProperty(input,'files',{configurable:true,get(){return selectedFiles},set(value){selectedFiles=value}})
 Object.defineProperty(input,'value',{configurable:true,get(){return selectedFiles.length?'C:\\fakepath\\'+selectedFiles[0].name:''},set(value){if(value==='')selectedFiles=[]}})
 d.querySelector('[data-a=savePDF]').click();await until(()=>d.querySelector('#cvStatus').textContent.includes('Encrypted PDF saved'))
 assert.equal(records.size,1)
 const record=[...records.values()][0];assert.equal(Buffer.from(record.cipher).includes(Buffer.from('private marker')),false)
 d.querySelector('[data-a=forgetPDF]').click();await until(()=>d.querySelector('#cvStatus').textContent.includes('Local copy removed'))
 assert.equal(records.size,0);assert.equal(input.files.length,0)
})
test('encrypted backup can be restored into a separate empty workspace',async t=>{
 const first=boot();t.after(async()=>{await first.w.flushVault();first.w.close()})
 await createWorkspace(first.d)
 const blobs=new Map();first.w.URL.createObjectURL=blob=>{blobs.set('blob:backup',blob);return 'blob:backup'};first.w.URL.revokeObjectURL=()=>{}
 first.w.HTMLAnchorElement.prototype.click=function(){}
 first.d.querySelector('nav [data-a="go:7"]').click();first.d.querySelector('[data-a=backup]').click()
 await until(()=>blobs.has('blob:backup'));const backup=await blobs.get('blob:backup').text()
 const second=boot();t.after(async()=>{await second.w.flushVault();second.w.close()})
 await until(()=>second.d.querySelector('[data-a=restore]'));second.d.querySelector('[data-a=restore]').click()
 await until(()=>second.d.querySelector('#box[open] input[type=file][name=file]'))
 const input=second.d.querySelector('#box input[type=file]'),file=new second.w.File([backup],'hirepilot-backup.json',{type:'application/json'});let selectedFiles=[file]
 Object.defineProperty(input,'files',{configurable:true,get(){return selectedFiles},set(value){selectedFiles=value}})
 Object.defineProperty(input,'value',{configurable:true,get(){return selectedFiles.length?'C:\\fakepath\\'+selectedFiles[0].name:''},set(value){if(value==='')selectedFiles=[]}})
 const form=second.d.querySelector('#box form');assert.equal(typeof form.onsubmit,'function',form.outerHTML);form.elements.pw.value='Synthetic UI audit password';await form.onsubmit({preventDefault(){},currentTarget:form})
 assert.equal(second.w.inspectDB().profile.name,'QA User')
 assert.equal(second.d.querySelector('#profile [name=name]').value,'QA User')
})
test('outreach pagination and follow-up sent or clear controls keep records accurate',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 w.inspectDB().contacts=Array.from({length:31},(_,i)=>({id:'person-'+i,company:'Company '+i,email:'recruiter'+i+'@company'+i+'.example',name:'Recruiter '+i,state:'New'}))
 d.querySelector('nav [data-a="go:4"]').click();await until(()=>d.querySelector('#contacts .lead'))
 assert.equal(d.querySelectorAll('#contacts .lead').length,30)
 d.querySelector('[data-a=nextpeople]').click();assert.equal(d.querySelectorAll('#contacts .lead').length,1)
 assert.match(d.querySelector('#totals').textContent,/Page 2 of 2/)
 d.querySelector('[data-a=prevpeople]').click();assert.equal(d.querySelectorAll('#contacts .lead').length,30)
 const sent={email:'recruiter0@company0.example',followDraft:Date.now(),followupState:'Draft opened'}
 w.inspectDB().outbox=[sent];d.querySelector('nav [data-a="go:8"]').click();await until(()=>d.querySelector('[data-a^="followSent:"]'))
 d.querySelector('[data-a^="followSent:"]').click();assert.equal(sent.followupState,'Sent');assert.ok(sent.followupSent)
 const unsent={email:'recruiter1@company1.example',followDraft:Date.now(),followupState:'Draft opened'};w.inspectDB().outbox.push(unsent);w.eval('batchProgress()')
 w.confirm=()=>true;d.querySelector('[data-a^="followClear:"]').click();assert.equal(unsent.followDraft,undefined);assert.equal(unsent.followupState,undefined)
})
test('job list search, filters, studio, recruiter match, and removal buttons work',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 d.querySelector('nav [data-a="go:1"]').click()
 d.querySelector('[data-a=job]').click();await until(()=>d.querySelector('#box[open] [name=company]'))
 const form=d.querySelector('#box form')
 form.elements.company.value='Example Labs';form.elements.role.value='Software Engineer';form.elements.deadline.value='2027-01-15'
 form.requestSubmit();await until(()=>d.querySelector('#list').textContent.includes('Example Labs'))
 const q=d.querySelector('#q');q.value='No such role';q.dispatchEvent(new w.Event('input'));assert.match(d.querySelector('#list').textContent,/0 roles/)
 q.value='Example';q.dispatchEvent(new w.Event('input'));assert.match(d.querySelector('#list').textContent,/Example Labs/)
 d.querySelector('#filter').value='Full-time';d.querySelector('#filter').dispatchEvent(new w.Event('change'))
 d.querySelector('#sort').value='Company';d.querySelector('#sort').dispatchEvent(new w.Event('change'))
 d.querySelector('#list [data-a^="job:"]').click();await until(()=>d.querySelector('#box[open] [data-a^="tailor:"]'))
 d.querySelector('#box [data-a^="tailor:"]').click();await until(()=>d.querySelector('#box').textContent.includes('Application studio'))
 d.querySelector('[data-a=close]').click()
 d.querySelector('#list [data-a^="job:"]').click();await until(()=>d.querySelector('#box[open] [data-a^="recruiters:"]'))
 d.querySelector('#box [data-a^="recruiters:"]').click();await until(()=>d.querySelector('#cq'))
 assert.equal(d.querySelector('#cq').value,'Example Labs')
 d.querySelector('nav [data-a="go:1"]').click()
 d.querySelector('#list [data-a^="job:"]').click();await until(()=>d.querySelector('#box[open] [data-a^="del:"]'))
 w.confirm=()=>true;d.querySelector('#box [data-a^="del:"]').click()
 await until(()=>d.querySelector('#list').textContent.includes('No matching roles'))
})
test('overview metrics, chart dates, global search, reminders, and settings controls work',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 d.querySelector('nav [data-a="go:1"]').click()
 d.querySelector('[data-a=job]').click();await until(()=>d.querySelector('#box[open] [name=company]'))
 const form=d.querySelector('#box form'),today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'})
 Object.assign(form.elements.company,{value:'Date Labs'});form.elements.role.value='Software Engineer';form.elements.location.value='Pune';form.elements.url.value='https://example.org/roles/date-labs';form.elements.status.value='Applied';form.elements.applied.value=today;form.elements.notes.value='Synthetic employer receipt QA-123';form.elements.deadline.value='2027-01-15';form.elements.follow.value='2027-01-12'
 form.requestSubmit();await until(()=>d.querySelector('#list').textContent.includes('Date Labs'))
 d.querySelector('nav [data-a="go:0"]').click();await until(()=>d.querySelector('.pilot'))
 const appliedMetric=Array.from(d.querySelectorAll('.metrics button')).find(b=>b.textContent.includes('Applied'))
 appliedMetric.click();await until(()=>appliedMetric.getAttribute('aria-pressed')==='true')
 assert.match(d.querySelector('.workspaceList').textContent,/Date Labs/)
 const day=d.querySelector('.workspaceList')?.querySelector('[data-a^="day:"]')||d.querySelector('[data-a^="day:"]')
 assert.ok(day,'overview includes the weekly application chart')
 day.click();await until(()=>d.querySelector('header strong').textContent==='Applications')
 d.querySelector('[data-a=search]').click();await until(()=>d.querySelector('#box[open] #find'))
 d.querySelector('#find').value='Date Labs';d.querySelector('#find').dispatchEvent(new w.Event('input'))
 d.querySelector('#box [data-a^="job:"]').click();await until(()=>d.querySelector('#box[open] [name=deadline]'))
 d.querySelector('[data-a=close]').click()
 d.querySelector('[data-a=reminders]').click();await until(()=>d.querySelector('#box[open]').textContent.includes('Application deadline'))
 assert.match(d.querySelector('#box').textContent,/Follow-up/)
 d.querySelector('#box [data-a^="job:"]').click();await until(()=>d.querySelector('#box[open] [name=follow]'))
 d.querySelector('[data-a=close]').click()
 d.querySelector('nav [data-a="go:6"]').click();await until(()=>d.querySelector('#profile'))
 d.querySelector('[data-a=extension]').click();assert.match(d.querySelector('#box').textContent,/Load the extension folder/)
 d.querySelector('[data-a=close]').click()
 d.querySelector('nav [data-a="go:7"]').click();await until(()=>d.querySelector('[data-a=backup]'))
 let downloaded=0;w.URL.createObjectURL=()=> 'blob:synthetic';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){downloaded++}
 d.querySelector('[data-a=backup]').click();await until(()=>downloaded===1)
 w.prompt=()=>null;d.querySelector('[data-a=erase]').click();assert.ok(w.localStorage.getItem('hirepilot-v1'))
 d.querySelector('[data-a=menu]').click();assert.ok(d.querySelector('#side').classList.contains('show'))
 d.querySelector('[data-a=menu]').click();assert.ok(!d.querySelector('#side').classList.contains('show'))
})
test('personalized outreach is editable, manual sent and reply states update tracking, Gmail setup is reachable',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 d.querySelector('nav [data-a="go:6"]').click();await until(()=>d.querySelector('#profile'))
 const profile=d.querySelector('#profile');profile.elements.roles.value='Software Engineer';profile.elements.locations.value='Pune, India';profile.elements.skills.value='Java, Python';profile.elements.intro.value='Built a Java service with measurable latency improvements.';profile.requestSubmit();await until(()=>d.querySelector('.pilot'))
 d.querySelector('nav [data-a="go:1"]').click();d.querySelector('[data-a=job]').click();await until(()=>d.querySelector('#box[open] [name=company]'))
 const job=d.querySelector('#box form');job.elements.company.value='Example Labs';job.elements.role.value='Software Engineer';job.elements.location.value='Pune';job.elements.url.value='https://examplelabs.example/jobs/software-engineer';job.elements.desc.value='Build Java and Python services.';job.requestSubmit();await until(()=>d.querySelector('#list').textContent.includes('Example Labs'))
 d.querySelector('nav [data-a="go:4"]').click();d.querySelector('[data-a=person]').click();await until(()=>d.querySelector('#box[open] [name=email]'))
 const contact=d.querySelector('#box form');contact.elements.company.value='Example Labs';contact.elements.email.value='recruiting@examplelabs.example';contact.elements.name.value='Synthetic Recruiter';contact.requestSubmit();await until(()=>d.querySelector('#contacts').textContent.includes('Example Labs'))
 d.querySelector('nav [data-a="go:5"]').click();await until(()=>d.querySelector('#contacts [data-a^="draft:"]'))
 d.querySelector('#contacts [data-a^="draft:"]').click();await until(()=>d.querySelector('#box[open] #letter'))
 const body=d.querySelector('#letter').textContent
 assert.match(body,/Synthetic Recruiter/);assert.match(body,/Java/);assert.match(body,/latency improvements/);assert.match(body,/examplelabs\.example\/jobs/)
 d.querySelector('#box [name=note]').value='I shipped the verified project listed in my profile.';d.querySelector('#box [name=note]').dispatchEvent(new w.Event('input'))
 assert.match(d.querySelector('#letter').textContent,/I shipped the verified project/)
 assert.equal((w.inspectDB().outbox||[]).length,0,'draft generation did not send or queue an email')
 d.querySelector('#box form').requestSubmit();await until(()=>!d.querySelector('#box').open)
 assert.equal(w.inspectDB().contacts[0].state,'Draft')
 const sent={company:'example labs',email:'recruiting@examplelabs.example',job:'https://examplelabs.example/jobs/software-engineer',time:Date.now()-8*86400000,method:'Mail app',state:'Pending'}
 w.inspectDB().outbox=[sent]
 d.querySelector('#contacts [data-a^="person:"]').click();await until(()=>d.querySelector('#box[open] [name=state]'))
 d.querySelector('#box [name=state]').value='Sent';d.querySelector('#box form').requestSubmit();await until(()=>!d.querySelector('#box').open)
 assert.equal(sent.state,'Sent');assert.ok(w.followAudit(sent),'manually confirmed mailto messages can be followed up')
 w.setTestConnection({email:'qa@example.org',send:{token:'synthetic-send-token',until:Date.now()+600000}})
 let gmailSends=0
 w.fetch=async(url,options)=>{assert.equal(String(url),'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');assert.equal(options.method,'POST');assert.equal(options.credentials,'omit');assert.ok(Buffer.from(JSON.parse(options.body).raw,'base64url').toString().includes('To: recruiting@examplelabs.example'));gmailSends++;return {ok:true,json:async()=>({id:'synthetic-gmail-message',threadId:'synthetic-gmail-thread'})}}
 w.confirm=()=>true
 d.querySelector('nav [data-a="go:8"]').click();await until(()=>d.querySelector('[data-a^="followDraft:"]'))
 d.querySelector('[data-a^="followDraft:"]').click();await until(()=>d.querySelector('#box[open]').textContent.includes('Follow up with Example Labs'))
 assert.match(d.querySelector('#box').textContent,/Verify the opening is current/)
 assert.ok(d.querySelector('[data-a^="followSend:"]'))
 d.querySelector('#box [name=body]').value='Synthetic reviewed follow-up.'
 d.querySelector('#box [data-a^="followSend:"]').click();await until(()=>!d.querySelector('#box').open&&w.inspectDB().outbox[0].followupState==='Sent')
 assert.equal(gmailSends,1);assert.equal(w.inspectDB().outbox[0].thread,'synthetic-gmail-thread')
 d.querySelector('nav [data-a="go:4"]').click();await until(()=>d.querySelector('#contacts [data-a^="person:"]'))
 d.querySelector('#contacts [data-a^="person:"]').click();await until(()=>d.querySelector('#box[open] [name=state]'))
 d.querySelector('#box [name=state]').value='Replied';d.querySelector('#box form').requestSubmit();await until(()=>!d.querySelector('#box').open)
 assert.equal(sent.state,'Replied');assert.ok(sent.replyAt);assert.equal(w.followAudit(sent),undefined)
 d.querySelector('nav [data-a="go:8"]').click();await until(()=>d.querySelector('[data-a=replies]'))
 d.querySelector('[data-a=replies]').click();await until(()=>d.querySelector('#box[open] [name=client]'))
 assert.match(d.querySelector('#box').textContent,/read-only access to message headers/)
 d.querySelector('[data-a=close]').click()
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
test('visible Automation pause, resume, cancel, and sync controls keep attempts reviewable',async t=>{
 const {w,d}=boot();t.after(async()=>{await w.flushVault();w.close()})
 await createWorkspace(d)
 d.documentElement.dataset.hpInstalled='0.8'
 const url='https://jobs.lever.co/example/role/apply',item={id:'synthetic-queue-id',url,state:'queued',reason:'Waiting for Chrome'}
 w.inspectDB().jobs.push({id:'synthetic-job-id',company:'Example Labs',role:'Software Engineer',location:'Pune',url,status:'Queued',type:'Full-time',attempt:{id:item.id,batch:true,state:'queued',time:new Date().toISOString(),reason:item.reason}})
 let paused=false,items=[{...item}]
 d.addEventListener('hp-batch',()=>{
  const {id,cmd}=JSON.parse(d.documentElement.dataset.hpBatch)
  if(cmd==='pause')paused=true
  if(cmd==='resume')paused=false
  if(cmd==='cancel')items=items.map(row=>({...row,state:'cancelled',reason:'Cancelled by user'}))
  d.documentElement.dataset.hpBatchReply=JSON.stringify({id,response:{ok:true,items,used:0,paused}})
  d.dispatchEvent(new w.Event('hp-batch-result'))
 })
 d.querySelector('nav [data-a="go:8"]').click();await until(()=>d.querySelector('[data-a=pauseBatch]'))
 d.querySelector('[data-a=pauseBatch]').click();await until(()=>d.querySelector('[data-a=continueBatch]'))
 assert.match(d.querySelector('#batchProgress').textContent,/Paused/)
 d.querySelector('[data-a=continueBatch]').click();await until(()=>d.querySelector('[data-a=pauseBatch]'))
 d.querySelector('[data-a=pauseBatch]').click();await until(()=>d.querySelector('[data-a=continueBatch]'))
 w.confirm=()=>true;d.querySelector('[data-a=stopBatch]').click();await until(()=>!d.querySelector('[data-a=continueBatch]'))
 assert.equal(w.inspectDB().jobs[0].status,'Saved')
 assert.equal(w.inspectDB().jobs[0].attempt,undefined)
 d.querySelector('[data-a=checkBatch]').click();await until(()=>d.querySelector('#syncStatus').textContent.includes('Chrome responded'))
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
