const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const scope=vm.createContext({crypto,URL,TextEncoder,TextDecoder,Blob,File,atob,btoa})
vm.runInContext(fs.readFileSync('web/boards.js','utf8')+['core','discover','matching','autopilot'].map(n=>fs.readFileSync('web/'+n+'.js','utf8').split('setInterval(')[0]).join('\n'),scope)
const p={name:'Test Person',email:'qa@example.org',roles:'Software Engineer',locations:'India, Remote',skills:'Java, Python',years:0,ctc:12}
const rules={limit:10,min:60,unknown:false,one:true,exclude:[]}
const opening={company:'GitLab',status:'Saved',role:'Software Engineer',source:'greenhouse',url:'https://job-boards.greenhouse.io/gitlab/jobs/123',location:'Remote, India',desc:'Java Python',pay:15,type:'Full-time'}
const plan=(jobs,r={},spent=0)=>scope.pilotPlan(jobs,p,{...rules,...r},spent)
test('relevant Indian jobs, no remote country mismatch or impersonated employer',()=>{
 assert.equal(plan([opening]).chosen.length,1)
 for(const change of [{location:'Remote, Poland'},{location:'Remote, United Kingdom'},{location:'Remote'},{company:'Stripe'},{url:'https://jobs.lever.co/gitlab/123'},{type:'Internship'},{commitment:'Part time'},{desc:'Java 2-4 years of required experience'},{role:'Intermediate Software Engineer'},{pay:11},{desc:'Rust'},{desc:'Java. Immediate joiners only.'}]){
  assert.equal(plan([{...opening,...change}]).chosen.length,0,JSON.stringify(change))
 }
})
test('ranking, employer exclusions and quota are enforced',()=>{
 const other={...opening,company:'Stripe',url:'https://job-boards.greenhouse.io/stripe/jobs/456',desc:'Java C++'}
 const result=plan([other,opening,{...opening,url:opening.url+'4'}],{},9)
 assert.equal(result.chosen[0],opening);assert.equal(result.chosen.length,1)
 assert.equal(plan([opening],{exclude:['gitlab']}).chosen.length,0)
 assert.equal(plan([opening],{},10).chosen.length,0)
 assert.equal(plan([opening,opening]).chosen.length,1)
 assert.equal(plan([other],{min:90}).chosen.length,0)
})
test('unverified compensation requires opt-in',()=>{
 const j={...opening,pay:''}
 assert.equal(plan([j]).chosen.length,0)
 assert.equal(plan([j],{unknown:true}).chosen.length,1)
})
test('remembered PDF round trip and wrong workspace rejection',async()=>{
 const k=await scope.derive('a test passphrase',[1,2,3,4])
 const pdf=new File(['%PDF-1.4 private contents'],'Private resume.pdf',{type:'application/pdf'})
 const record=await scope.encodePDF(pdf,k)
 assert.ok(!Buffer.from(record.cipher).includes('private contents'))
 const out=await scope.decodePDF(record,k)
 assert.equal(out.name,pdf.name);assert.equal(await out.text(),await pdf.text())
 await assert.rejects(scope.decodePDF(record,await scope.derive('another test passphrase',[1,2,3,4])))
 await assert.rejects(scope.encodePDF(new File(['fake'],'test.pdf'),k))
})
