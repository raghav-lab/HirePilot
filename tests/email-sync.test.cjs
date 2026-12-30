const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
function harness(){
 const time=Date.now(),calls=[]
 const jobs=[
  {id:'ion-1',company:'ION Group',role:'Software Developer',status:'Review',url:'https://jobs.lever.co/ion/123',attempt:{time:new Date(time-3600000).toISOString()}},
  {id:'openai-1',company:'OpenAI',role:'Software Engineer',status:'Applied',url:'https://jobs.ashbyhq.com/openai/456',applied:new Date(time-86400000).toISOString().slice(0,10)}
 ]
 const records={
  m1:{id:'m1',threadId:'t1',internalDate:String(time-30000),labelIds:['INBOX'],payload:{headers:[{name:'From',value:'ION Recruiting <talent@iongroup.example>'},{name:'Subject',value:'Application received: Software Developer 2027'},{name:'Date',value:'Tue, 29 Dec 2026 10:00:00 +0000'}]}},
  m2:{id:'m2',threadId:'t2',internalDate:String(time-20000),labelIds:['INBOX'],payload:{headers:[{name:'From',value:'OpenAI <recruiting@openai.example>'},{name:'Subject',value:'Interview invitation for Software Engineer'},{name:'Date',value:'Tue, 29 Dec 2026 10:00:00 +0000'}]}},
  m3:{id:'m3',threadId:'t3',internalDate:String(time-10000),labelIds:['INBOX'],payload:{headers:[{name:'From',value:'Unknown <jobs@unknown.example>'},{name:'Subject',value:'Application received'}]}}
 }
 const fetch=async(url,options={})=>{
  calls.push({url:String(url),options})
  assert.equal(options.credentials,'omit')
  assert.equal(options.redirect,'error')
  assert.equal(options.headers.Authorization,'Bearer metadata-token')
  assert.ok(!String(url).includes('format=full'),'Email body was not requested')
  assert.ok(options.method!=='POST','No email send request is permitted in this test')
  if(String(url).includes('/messages?labelIds=INBOX&maxResults=100'))return Response.json({messages:['m1','m2','m3'].map(id=>({id,threadId:records[id].threadId}))})
  const id=String(url).match(/\/messages\/([^?]+)/)?.[1]
  assert.ok(records[id],`Unexpected Gmail message metadata request: ${url}`)
  assert.match(String(url),/format=metadata/)
  return Response.json(records[id])
 }
 const context=vm.createContext({
  Date,URL,AbortSignal,Response,TextEncoder,fetch,
  document:{addEventListener(){}},
  db:{profile:{email:'me@example.org'},jobs,contacts:[],outbox:[]},
  key:true,syncError:false,view:8,
  persist(){},batchProgress(){},toast(){},
  console
 })
 vm.runInContext(fs.readFileSync('web/core.js','utf8')+'\n'+fs.readFileSync('web/outreach.js','utf8')+'\n'+fs.readFileSync('web/studio.js','utf8')+'\nconnected={email:"me@example.org",metadata:{token:"metadata-token",until:Date.now()+600000}};globalThis.runSync=syncApplicationMail;globalThis.state=()=>({db,connected});',context)
 return {context,calls,jobs}
}
test('read-only Gmail sync matches role headers and proposes, but never changes, application stages',async()=>{
 const h=harness(),result=await h.context.runSync(),state=h.context.state()
 assert.equal(result.scanned,3)
 assert.equal(result.matches,2)
 assert.equal(state.db.mailSuggestions.length,2)
 assert.deepEqual(Array.from(state.db.mailSuggestions,x=>x.jobId).sort(),['ion-1','openai-1'])
 assert.ok(state.db.mailSuggestions.some(x=>x.signal==='Application confirmation'))
 assert.ok(state.db.mailSuggestions.some(x=>x.signal==='Interview update'))
 assert.deepEqual(state.db.jobs.map(x=>x.status),['Review','Applied'])
 assert.equal(h.calls.filter(x=>x.options.method==='POST').length,0)
 const before=h.calls.length
 await h.context.runSync()
 assert.equal(h.calls.length-before,1,'Second sync should list inbox IDs but skip already read headers')
})
test('Gmail header matching does not guess an employer from a generic confirmation subject',async()=>{
 const h=harness()
 vm.runInContext('globalThis.matchCompany=companyHeaderMatch',h.context)
 assert.equal(h.context.matchCompany({company:'ION Group'},'noreply@notifications.example','Application received'),false)
})
