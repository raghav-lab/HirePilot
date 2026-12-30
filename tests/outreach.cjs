const fs=require('fs'),assert=require('node:assert/strict'),document={addEventListener(){}}
eval(fs.readFileSync('web/boards.js','utf8')+['core','discover','matching','outreach','studio'].map(n=>fs.readFileSync('web/'+n+'.js','utf8').split('setInterval(')[0]).join('\n')+`
 const db=empty()
 Object.assign(db.profile,{email:'me@example.org',name:'Test User',skills:'Java, SQL'})
 const rows=[['Total',[['Company Name','HR Name','HR Email ID'],['Acme','Recruiter','hr@acme.example'],['Other','Other','other@other.example'],['Test','Test','other@other.example'],['Acme','Second','jobs@acme.example']]]]
 db.contacts=collectLists(rows).contacts
 const [c,blocked,c2]=db.contacts
 const j={company:'Acme',role:'Software Engineer',location:'Noida',desc:'Java SQL',type:'Full-time',pay:12,status:'Saved',url:'https://acme.example/jobs/123',id:'1'}
 db.jobs=[j]
 assert.equal(guard(c,j,db),'')
 assert.ok(contactGate(blocked,db));assert.ok(contactGate({...c,email:'recruiter@acmelabs.example'},db))
 for(const bad of [{company:'Acme Labs'},{role:'Business Development Manager'},{role:'Sales Software Engineer'},{location:'US-Remote'},{role:'Senior Software Engineer'},{desc:'Ruby'},{status:'Archived'},{exp:2},{type:'Internship',pay:30000,proof:'contract'},{url:''},{pay:5}])assert.ok(guard(c,{...j,...bad},db),JSON.stringify(bad))
 assert.equal(guard(c,{...j,type:'Internship',pay:30001,proof:'source'},db),'')
 assert.ok(guard({...c,state:'Opted out'},j,db))
 assert.throws(()=>rawMail('good@example.example','a@foo.example\\r\\nBcc:x@bad.example','x','test'))
 const match=j=>evaluate(j,db.profile); const m=message(c,j,'Test')
 const el={f:{dataset:{job:'1'},elements:{note:{value:'Test'}}},verified:{checked:true},chooseJob:{value:'1'},letter:{textContent:m.body}}
 const $=n=>el[n],key=true,syncError=false,saveQueue=Promise.resolve(),confirm=()=>true,today=()=>new Date().toISOString().slice(0,10),closeBox=()=>{},render=()=>{},toast=()=>{},persist=()=>{}
 connected={email:db.profile.email,send:{until:Date.now()+999999,token:'test'}}
 assert.equal(activeMailbox('send'),true);assert.equal(activeMailbox('metadata'),false)
 let calls=0
 const fetch=async(url,opts)=>{calls++;if(calls===2)throw Error('timeout');const mime=Buffer.from(JSON.parse(opts.body).raw,'base64url').toString();assert.ok(mime.includes('To: hr@acme.example'));return {ok:true,json:async()=>({id:'ack'})}}
;(async()=>{
 await deliver(c.id,true)
 assert.equal(c.state,'Sent');assert.equal(calls,1);assert.ok(guard(c2,j,db))
 await assert.rejects(deliver(c.id,true));assert.equal(calls,1)
 db.outbox=[];c.state='New';c.date='';db.contacts=[c]
 await deliver(c.id,true)
 assert.equal(c.state,'Pending');assert.equal(calls,2)
 await assert.rejects(deliver(c.id,true))
 c.state='Sent';c.draftURL=j.url
 const follow={company:'acme',email:c.email,job:j.url,time:Date.now()-8*86400000,state:'Sent'}
 db.outbox=[follow];el.f={dataset:{},elements:{body:{value:'Checking whether the role remains open.'}}}
 await sendFollowup(0)
 assert.equal(follow.followupState,'Sent');assert.equal(follow.reference,'ack');assert.equal(calls,3)
 await assert.rejects(sendFollowup(0),/Check reply status/)
 assert.equal(calls,3,'an uncertain or completed follow-up is not sent again')
 console.log('Outreach checks passed')
})().catch(e=>{console.error(e);process.exitCode=1})
`)
