const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
const deny=(code=403)=>new Response(null,{status:code,headers})
const json=v=>Response.json(v,{headers})
const token=()=>crypto.randomUUID()+crypto.randomUUID()
const cookie=(key,value,n)=>'__Host-'+key+'='+value+'; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age='+n
const read=(r,key)=>(r.headers.get('Cookie')||'').split(/;\s*/).find(v=>v.startsWith('__Host-'+key+'='))?.split('=')[1]||''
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
function redirect(url,...cookies){
 const h=new Headers({...headers,Location:url})
 for(const v of cookies)h.append('Set-Cookie',v)
 return new Response(null,{status:303,headers:h})
}
async function digest(s){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function account(req,env){
 const u=new URL(req.url),path=u.pathname,db=env.DB
 if(!db||!env.GOOGLE_ID||!env.GOOGLE_SECRET||env.APP_ORIGIN!==u.origin||u.protocol!=='https:')return deny(503)
 const callback=u.origin+'/auth/callback',now=Date.now()
 if(path==='/auth/login'&&req.method==='GET'){
  const state=token()
  const q=new URLSearchParams({client_id:env.GOOGLE_ID,redirect_uri:callback,response_type:'code',scope:'openid email',state,prompt:'select_account'})
  return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+q,cookie('state',state,600))
 }
 if(path==='/auth/callback'&&req.method==='GET'){
  const state=read(req,'state'),code=u.searchParams.get('code')
  if(!state||state!==u.searchParams.get('state')||!code)return deny()
  const res=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',body:new URLSearchParams({code,client_id:env.GOOGLE_ID,client_secret:env.GOOGLE_SECRET,redirect_uri:callback,grant_type:'authorization_code'})})
  if(!res.ok)return deny()
  const {access_token}=await res.json()
  if(!access_token)return deny()
  const who=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{redirect:'error',headers:{Authorization:'Bearer '+access_token}})
  if(!who.ok)return deny()
  const info=await who.json()
  if(info.email_verified!==true||!info.sub)return deny()
  const sid=token()
  await db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now).run()
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await digest(sid),info.sub,now+28800000).run()
  return redirect('/',cookie('state','',0),cookie('session',sid,28800))
 }
 if(req.headers.get('X-HirePilot')!=='1'||(req.method!=='GET'&&req.headers.get('Origin')!==u.origin))return deny()
 const sid=read(req,'session')
 const hash=sid?await digest(sid):''
 const user=hash&&await db.prepare('SELECT owner FROM sessions WHERE token=? AND expires>?').bind(hash,now).first()
 if(path==='/api/session')return json({accounts:true,signedIn:!!user})
 if(!user)return deny(401)
 if(path==='/auth/logout'&&req.method==='POST'){
  await db.prepare('DELETE FROM sessions WHERE token=?').bind(hash).run()
  return new Response(null,{status:204,headers:{...headers,'Set-Cookie':cookie('session','',0)}})
 }
 if(path==='/api/jobs')return null
 if(path==='/api/account'&&req.method==='DELETE'){
  let confirmation
  try{confirmation=await boundedJson(req,1024)}catch(error){return deny(error.status||400)}
  if(confirmation?.confirm!==true||confirmation?.phrase!=='DELETE')return deny(400)
  await db.batch([
   db.prepare('DELETE FROM vaults WHERE owner=?').bind(user.owner),
   db.prepare('DELETE FROM sessions WHERE owner=?').bind(user.owner),
  ])
  return new Response(null,{status:204,headers:{...headers,'Set-Cookie':cookie('session','',0)}})
 }
 if(path!=='/api/vault')return deny(404)
 if(req.method==='GET')return json(await db.prepare('SELECT revision,cipher FROM vaults WHERE owner=?').bind(user.owner).first()||{revision:'',cipher:''})
 if(req.method!=='POST')return deny(400)
 let payload
 try{payload=await boundedJson(req,1800000)}catch(error){return deny(error.status||400)}
 const {revision,cipher}=payload||{}
 if(typeof revision!=='string'||typeof cipher!=='string'||cipher.length>1700000)return deny(413)
 const obj=JSON.parse(cipher)
 if(obj.v!==1||!Array.isArray(obj.iv)||!Array.isArray(obj.salt)||typeof obj.data!=='string')return deny(400)
 const rev=crypto.randomUUID()
 const result=revision?
  await db.prepare('UPDATE vaults SET revision=?,cipher=?,updated=? WHERE owner=? AND revision=?').bind(rev,cipher,now,user.owner,revision).run():
  await db.prepare('INSERT OR IGNORE INTO vaults VALUES(?,?,?,?)').bind(user.owner,rev,cipher,now).run()
 return result.meta.changes===1?json({revision:rev}):deny(409)
}
