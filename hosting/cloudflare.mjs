import {account} from './accounts.mjs'
import '../web/boards.js'
const boards=globalThis.HirePilotBoards
export const refreshCrons=['17 1 * * *','17 5 * * *','17 9 * * *','17 13 * * *','17 17 * * *']
const boardShards=Array.from({length:refreshCrons.length},()=>[])
boards.forEach((board,index)=>boardShards[index%boardShards.length].push(board))
const headers={'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}
async function boundedJson(req,maxBytes){
 const declared=req.headers.get('Content-Length')
 if(declared&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))throw Object.assign(Error(),{status:413})
 if(!req.body)throw Object.assign(Error(),{status:400})
 const reader=req.body.getReader(),chunks=[]
 let size=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>maxBytes){await reader.cancel();throw Object.assign(Error(),{status:413})}
   chunks.push(value)
  }
 }finally{reader.releaseLock()}
 const bytes=new Uint8Array(size)
 let offset=0
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 try{return JSON.parse(new TextDecoder().decode(bytes))}catch{throw Object.assign(Error(),{status:400})}
}
async function board(req){
 if(req.method!=='POST'||req.headers.get('X-HirePilot')!=='1')return new Response(null,{status:403})
 let payload
 try{payload=await boundedJson(req,4096)}catch(error){return new Response(null,{status:error.status||400})}
 const {provider,slug}=payload||{}
 if(typeof slug!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,89}$/.test(slug))return new Response(null,{status:400})
 const endpoints=new Map([
 ['greenhouse','https://boards-api.greenhouse.io/v1/boards/'+slug+'/jobs?content=true'],
 ['lever','https://api.lever.co/v0/postings/'+slug+'?mode=json'],
 ['ashby','https://api.ashbyhq.com/posting-api/job-board/'+slug+'?includeCompensation=true']])
 if(!endpoints.has(provider))return new Response(null,{status:400})
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000)
 try{
  const r=await fetch(endpoints.get(provider),{redirect:'error',signal:ctrl.signal,headers:{Accept:'application/json'}})
  if(!r.ok)throw Error()
  const stream=r.body.getReader(),dec=new TextDecoder()
  let raw='',size=0
  while(true){
   const {done,value}=await stream.read()
   if(done)break
   if((size+=value.length)>12000000){ctrl.abort();throw Error()}
   raw+=dec.decode(value,{stream:true})
  }
  const data=JSON.parse(raw+dec.decode()),rows=Array.isArray(data)?data:data.jobs
  const keys=['id','title','text','location','categories','applyUrl','absolute_url','jobUrl','hostedUrl','employmentType','salaryRange','compensation','descriptionPlain','createdAt','publishedAt','updated_at','descriptionText','content']
  return Response.json(rows.slice(0,2000).map(j=>Object.fromEntries(keys.filter(k=>j[k]!=null).map(k=>[k,typeof j[k]==='string'?j[k].slice(0,12000):j[k]]))),{headers})
 }finally{clearTimeout(timer)}
}
export async function refresh(env,cron=refreshCrons[0]){
 if(!env.DB)return
 const shardIndex=refreshCrons.indexOf(cron)
 if(shardIndex<0)return
 const pending=boardShards[shardIndex].slice()
 async function next(){
 while(pending.length){
 const {provider,slug}=pending.shift()
 try{
 const res=await board(new Request('https://worker.invalid/api/jobs',{method:'POST',headers:{'X-HirePilot':'1'},body:JSON.stringify({provider,slug})}))
 if(!res.ok)continue
 const raw=await res.text()
 if(new TextEncoder().encode(raw).length<=1500000)await env.DB.prepare('INSERT OR REPLACE INTO boards VALUES(?,?,?)').bind(provider+'/'+slug,Date.now(),raw).run()
 }catch{/* Keep the previous timestamp. Stale responses are never served. */}
 }
 }
 await Promise.all([next(),next(),next()])
}
export default {scheduled(event,env,ctx){ctx.waitUntil(refresh(env,event.cron))},async fetch(req,env){
 const path=new URL(req.url).pathname
 if(env.DB&&(path.startsWith('/api/')||path.startsWith('/auth/'))){
  try{
   const result=await account(req,env)
   if(result)return result
   if(req.method==='POST'&&req.headers.get('Origin')===new URL(req.url).origin){
    const {provider,slug}=await req.clone().json()
    const row=await env.DB.prepare('SELECT jobs FROM boards WHERE source=? AND refreshed>?').bind(provider+'/'+slug,Date.now()-3600000).first()
    if(row)return new Response(row.jobs,{headers:{...headers,'Content-Type':'application/json'}})
   }
  }catch{return new Response(null,{status:503})}
 }
 if(path==='/api/jobs'){
  if(req.headers.get('origin')!==new URL(req.url).origin)return new Response(null,{status:403})
  try{return await board(req)}catch{return new Response(null,{status:502})}
 }
 if(path.startsWith('/api/'))return new Response(null,{status:404})
 const a=await env.ASSETS.fetch(req)
 const r=new Response(a.body,a)
 r.headers.set('Cross-Origin-Opener-Policy','same-origin-allow-popups')
 r.headers.set('Content-Security-Policy',"default-src 'self'; worker-src 'self' blob:; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://gmail.googleapis.com https://api.lever.co https://boards-api.greenhouse.io https://api.ashbyhq.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
 for(const [k,v] of Object.entries(headers))r.headers.set(k,v)
 return r
}}
