const headers={'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Cross-Origin-Opener-Policy':'same-origin-allow-popups'}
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
async function vaultRequest(req,env){
 const uid=req.headers.get('oai-authenticated-user-id')
 if(!uid||req.headers.get('X-HirePilot')!=='1')return new Response(null,{status:403})
 const path='profiles/'+encodeURIComponent(uid)+'.json'
 const bucket=env.BUCKET
 if(!bucket)return new Response(null,{status:503,headers})
 if(req.method==='GET'){
  const obj=await bucket.get(path)
  return Response.json(obj?{revision:obj.etag,cipher:await obj.text()}:{revision:'',cipher:''},{headers})
 }
 if(req.method==='DELETE'){
  let confirmation
  try{confirmation=await boundedJson(req,1024)}catch(error){return new Response(null,{status:error.status||400,headers})}
  if(confirmation?.confirm!==true||confirmation?.phrase!=='DELETE')return new Response(null,{status:400,headers})
  await bucket.delete(path)
  return new Response(null,{status:204,headers})
 }
 if(req.method!=='POST')return new Response(null,{status:400})
 let payload
 try{payload=await boundedJson(req,8000000)}catch(error){return new Response(null,{status:error.status||400,headers})}
 const {revision,cipher}=payload||{}
 if(typeof revision!=='string'||typeof cipher!=='string'||cipher.length>6500000)return new Response(null,{status:400})
 const obj=JSON.parse(cipher)
 if(obj.v!==1||!Array.isArray(obj.salt)||!Array.isArray(obj.iv)||typeof obj.data!=='string')return new Response(null,{status:400})
 const saved=await bucket.put(path,cipher,{onlyIf:revision?{etagMatches:revision}:{etagDoesNotMatch:'*'}})
 if(!saved)return new Response(null,{status:409})
 return Response.json({revision:saved.etag},{headers})
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname
 if(path==='/api/vault'||path==='/api/account')return vaultRequest(req,env)
 if(path==='/api/jobs'){try{return await board(req)}catch{return new Response(null,{status:502})}}
 const name=path==='/'?'/index.html':path
 if(!Object.hasOwn(assets,name))return new Response('Missing',{status:404})
 if(name==='/HirePilot-0.8.0.zip')return new Response(Uint8Array.from(atob(assets[name]),c=>c.charCodeAt(0)),{headers:{...headers,'Content-Type':'application/zip','Content-Disposition':'attachment; filename="HirePilot-0.8.0.zip"'}})
 const type=({html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',svg:'image/svg+xml'})[name.split('.').pop()]||'text/plain'
 return new Response(assets[name],{headers:{...headers,'Content-Type':type+'; charset=utf-8','Content-Security-Policy':"default-src 'self'; worker-src 'self' blob:; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://gmail.googleapis.com https://api.lever.co https://boards-api.greenhouse.io https://api.ashbyhq.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}})
}}
