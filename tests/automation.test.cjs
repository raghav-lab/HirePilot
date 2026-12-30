const vm=require('node:vm'),fs=require('node:fs'),test=require('node:test'),assert=require('node:assert/strict')
const origin='http://127.0.0.1:9031',email='qa@example.org'
function setup(){
 const store={expires:Date.now()+900000,pairedOrigin:origin,p:{email,name:'Test User'}},calls=[]
 const api={get:()=>structuredClone(store),set:v=>Object.assign(store,structuredClone(v))}
 const c=vm.createContext({URL,crypto,chrome:{storage:{session:api,local:api},runtime:{onMessage:{addListener(){}}},alarms:{create(){},clear(){},onAlarm:{addListener(){}}}},navigator:{locks:{request:(name,f)=>f()}},canonical:u=>u.href,dispatchApply:(m,s,cb)=>{calls.push(m.url);cb({state:'attempted'})}})
 vm.runInContext(fs.readFileSync('extension/queue.js','utf8'),c)
 const run=(cmd,n=2,limit=2)=>c.queueCommand({cmd,email,limit,items:Array.from({length:n},(_,i)=>({id:crypto.randomUUID(),url:'https://jobs.lever.co/qa/'+i}))},origin)
 return {store,calls,c,run}
}
test('one dispatch per tick, cap survives new batches',async()=>{
 const {c,calls,run}=setup();await run('start');await c.tick();assert.equal(calls.length,1)
 await c.tick();await c.tick();assert.equal(calls.length,2);await assert.rejects(run('start',1))
})
test('pause, resume, cancellation and expiry',async()=>{
 const {c,calls,run,store}=setup();await run('start');await run('pause');await c.tick();assert.equal(calls.length,0)
 await run('resume');await c.tick();await run('cancel');await c.tick();assert.equal(calls.length,1)
 await run('start',1);store.expires=1;await c.tick();assert.equal(calls.length,1)
})
test('origin, email, link and cap validation',async()=>{
 const {run,c}=setup()
 await assert.rejects(run('start',2,1));await assert.rejects(run('start',1,101))
 await assert.rejects(c.queueCommand({cmd:'start',email},'https://example.org'))
 await assert.rejects(c.queueCommand({cmd:'start',email:'x'},origin))
 assert.ok(!vm.runInContext("safeJob('https://jobs.lever.co.other.example/x/abc')",c))
})
test('reply signal uses tracked sender after sent message, ignores other addresses',()=>{
 const c=vm.createContext({URL,TextEncoder,document:{addEventListener(){}}})
 vm.runInContext(['core','studio'].map(f=>fs.readFileSync('web/'+f+'.js','utf8')).join('\n'),c)
 const sent={labelIds:['SENT']},reply={internalDate:'1234',payload:{headers:[{name:'From',value:'QA <qa@example.org>'},{name:'Subject',value:'Interview invitation'}]}}
 assert.equal(c.threadSignal([sent,reply],email).interview,true)
 assert.equal(c.threadSignal([reply,sent],email),null)
 assert.equal(c.threadSignal([sent,reply],'bad@example.org'),null)
 assert.equal(c.threadSignal([sent,{...reply,labelIds:['SPAM']}],email),null)
})
test('resume prioritizes matching skills and omits missing qualifications',()=>{
 const c=vm.createContext({URL,TextEncoder,document:{addEventListener(){}}})
 vm.runInContext(['core','studio'].map(f=>fs.readFileSync('web/'+f+'.js','utf8')).join('\n'),c)
 const p={skills:'Python, Java',projects:'Built Java service',name:'QA'}
 const draft=c.roleDraft({role:'Developer',desc:'Java SQL'},p)
 assert.ok(draft.includes('Java, python'));assert.ok(!draft.includes('SQL'))
 assert.equal(c.evidence('Java project',p),p.projects)
})
test('only explicit INR salary intervals yield LPA and follow-ups respect opt-outs',()=>{
 const c=vm.createContext({URL,TextEncoder,document:{addEventListener(){}}})
 vm.runInContext(fs.readFileSync('web/boards.js','utf8')+['core','discover','matching','studio'].map(f=>fs.readFileSync('web/'+f+'.js','utf8').split('setInterval(')[0]).join('\n'),c)
 const salaryRange={currency:'INR',interval:'year',min:1400000}
 assert.equal(c.annualLpa({salaryRange}),14)
 assert.equal(c.annualLpa({salaryRange:{...salaryRange,interval:'month'}}),168)
 const email='hr@acme.example',url='https://acme.example/roles/1'
 const d={profile:{name:'Tester',skills:'Java',email:'t@example.org',roles:'Developer',locations:'Pune'},contacts:[{email,state:'Sent',company:'Acme'}],jobs:[{url,company:'Acme',role:'Java Developer',location:'Pune',status:'Saved',desc:'Java',type:'Full-time'}]}
 const r={state:'Sent',company:'acme',thread:'t',time:Date.now()-8*86400000,checked:Date.now(),email,job:url}
 assert.ok(c.followTarget(r,d))
 d.blocked=[email];assert.ok(!c.followTarget(r,d))
})
test('parse mixed resume layout without assuming school grades or project URLs',()=>{
 const c=vm.createContext({TextEncoder})
 vm.runInContext(fs.readFileSync('web/core.js','utf8'),c)
 const r=c.parseProfile('Test Student   +91-99999 99999\nLinkedIn\nB.Tech in Information Technology   student@example.org\nNational Institute of Technology, Sample   GitHub\nEducation\nCGPA 8.0/10    2023–2027\nSenior Secondary  94% 2022\nMatriculation 98% 2020\nProjects\nJava parser\nAchievements\nFinalist\nhttps://github.com/student/repo')
 assert.equal(r.name,'Test Student');assert.equal(r.year,'2027');assert.equal(r.college,'National Institute of Technology, Sample')
 assert.equal(r.specialization,'Information Technology');assert.equal(r.classX,'2020');assert.equal(r.classXII,'2022')
 assert.equal(r.cgpa,'8.0');assert.equal(r.cgpaX,undefined);assert.equal(r.projects,'Java parser');assert.equal(r.github,'')
})
test('direct pairing distinguishes missing session, expiry, email and origin without dispatch',async()=>{
 const {c,store,calls,run}=setup()
 delete store.p
 assert.match((await run('pairStatus')).reason,/No saved/)
 const pair=()=>c.queueCommand({cmd:'pair',email,profile:{email,name:'QA'}},origin)
 await pair()
 assert.equal((await run('pairStatus')).paired,true)
 assert.match((await c.queueCommand({cmd:'pairStatus',email:'other'},origin)).reason,/email/)
 assert.match((await c.queueCommand({cmd:'pairStatus',email},'https://example.org')).reason,/different site/)
 store.expires=1
 assert.match((await run('pairStatus')).reason,/expired/)
 await pair();await run('start',1)
 await assert.rejects(pair(),/current batch/)
 assert.equal(calls.length,0)
})
