import {account} from './accounts.mjs'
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
async function cachedBoard(env,provider,slug){
 if(!env.BOARD_CACHE||!['lever','greenhouse','ashby'].includes(provider)||typeof slug!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,89}$/.test(slug))return null
 try{
  const key=provider+'/'+slug,metaObject=await env.BOARD_CACHE.get('meta/'+key+'.json')
  if(!metaObject)return null
  const meta=JSON.parse(await metaObject.text()),fetchedAt=Number(meta.fetched_at)
  if(meta.schema!==1||!Number.isFinite(fetchedAt)||Date.now()-fetchedAt<0||Date.now()-fetchedAt>36*60*60*1000)return null
  const object=await env.BOARD_CACHE.get('boards/'+key+'.json')
  if(!object)return null
  return new Response(object.body,{headers:{...headers,'Content-Type':'application/json','X-HirePilot-Cache':'r2-hit','X-HirePilot-Fetched-At':String(fetchedAt)}})
 }catch{return null}
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname
 if(path==='/healthz'){
  if(!env.DB||!env.BOARD_CACHE)return new Response('unavailable',{status:503,headers})
  try{await env.DB.prepare('SELECT 1 AS ready').first();return Response.json({status:'ok'},{headers})}
  catch{return new Response('unavailable',{status:503,headers})}
 }
 if(env.DB&&(path.startsWith('/api/')||path.startsWith('/auth/'))){
  try{
   const result=await account(req,env)
   if(result)return result
  }catch{return new Response(null,{status:503})}
 }
 if(path==='/api/jobs'){
  if(req.headers.get('origin')!==new URL(req.url).origin)return new Response(null,{status:403})
  if(req.method!=='POST'||req.headers.get('X-HirePilot')!=='1')return new Response(null,{status:403})
  let payload
  try{payload=await req.clone().json()}catch{return await board(req)}
  try{
   const cached=await cachedBoard(env,payload?.provider,payload?.slug)
   if(cached)return cached
   if(env.DB&&['lever','greenhouse','ashby'].includes(payload?.provider)&&typeof payload?.slug==='string'){
    const row=await env.DB.prepare('SELECT jobs FROM boards WHERE source=? AND refreshed>?').bind(payload.provider+'/'+payload.slug,Date.now()-3600000).first()
    if(row)return new Response(row.jobs,{headers:{...headers,'Content-Type':'application/json','X-HirePilot-Cache':'d1-hit'}})
   }
   return await board(req)
  }catch{return new Response(null,{status:502})}
 }
 if(path.startsWith('/api/'))return new Response(null,{status:404})
 const a=await env.ASSETS.fetch(req)
 const r=new Response(a.body,a)
 r.headers.set('Cross-Origin-Opener-Policy','same-origin-allow-popups')
 r.headers.set('Content-Security-Policy',"default-src 'self'; worker-src 'self' blob:; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://gmail.googleapis.com https://api.lever.co https://boards-api.greenhouse.io https://api.ashbyhq.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
 for(const [k,v] of Object.entries(headers))r.headers.set(k,v)
 return r
}}
