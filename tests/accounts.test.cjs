const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {DatabaseSync}=require('node:sqlite')
const origin='https://hp.example.org'
function setup(){
 const db=new DatabaseSync(':memory:')
 db.exec(fs.readFileSync('hosting/accounts.sql','utf8'))
 const prepare=s=>({bind:(...args)=>({first:()=>db.prepare(s).get(...args),run:()=>({meta:db.prepare(s).run(...args)})})})
 const env={DB:{prepare,batch:async statements=>Promise.all(statements.map(statement=>statement.run()))},GOOGLE_SECRET:'test',GOOGLE_ID:'test',APP_ORIGIN:origin}
 return {db,env}
}
test('Google flow, account separation, stale writes, logout and expiry',async t=>{
 const {default:service}=await import('../hosting/cloudflare.mjs')
 const {db,env}=setup();t.after(()=>db.close())
 const call=(path,cookie='',body)=>service.fetch(new Request(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,Cookie:cookie,'X-HirePilot':'1'},body}),env)
 const old=global.fetch;t.after(()=>global.fetch=old)
 let owner='first'
 global.fetch=async url=>Response.json(url.endsWith('token')?{access_token:'mock'}:{sub:owner,email_verified:true})
 const login=async()=>{
 const start=await call('/auth/login')
 const state=new URL(start.headers.get('location')).searchParams.get('state')
 const r=await call('/auth/callback?code=mock&state='+state,'__Host-state='+state)
 assert.equal(r.status,303)
 return r.headers.getSetCookie().find(s=>s.startsWith('__Host-session')).split(';')[0]
 }
 assert.equal((await call('/auth/callback?code=x&state=bad')).status,403)
 assert.equal((await call('/api/vault')).status,401)
 const a=await login()
 const oversizedBoard=await service.fetch(new Request(origin+'/api/jobs',{method:'POST',headers:{Origin:origin,Cookie:a,'X-HirePilot':'1'},body:JSON.stringify({provider:'lever',slug:'test',extra:'x'.repeat(8192)})}),env)
 assert.equal(oversizedBoard.status,413)
 const b=JSON.stringify({revision:'',cipher:JSON.stringify({data:'cipher',v:1,iv:[],salt:[]})})
 assert.equal((await call('/api/vault',a,b)).status,200)
 assert.equal((await call('/api/vault',a,b)).status,409)
 owner='second';const other=await login()
 assert.equal((await (await call('/api/vault',other)).json()).cipher,'')
 await call('/auth/logout',a,'{}')
 assert.equal((await call('/api/vault',a)).status,401)
 db.exec('UPDATE sessions SET expires=0')
 assert.equal((await call('/api/vault',other)).status,401)
})
test('explicit account deletion clears encrypted vault and every account session',async t=>{
 const {default:service}=await import('../hosting/cloudflare.mjs')
 const {db,env}=setup();t.after(()=>db.close())
 const old=global.fetch;t.after(()=>global.fetch=old)
 global.fetch=async url=>Response.json(url.endsWith('token')?{access_token:'mock'}:{sub:'delete-owner',email_verified:true})
 const login=async()=>{
  const start=await service.fetch(new Request(origin+'/auth/login'),env)
  const state=new URL(start.headers.get('location')).searchParams.get('state')
  const response=await service.fetch(new Request(origin+'/auth/callback?code=mock&state='+state,{headers:{Cookie:'__Host-state='+state}}),env)
  return response.headers.getSetCookie().find(value=>value.startsWith('__Host-session')).split(';')[0]
 }
 const first=await login(),second=await login()
 const vault=JSON.stringify({revision:'',cipher:JSON.stringify({v:1,data:'synthetic-cipher',iv:[],salt:[]})})
 const save=await service.fetch(new Request(origin+'/api/vault',{method:'POST',headers:{Origin:origin,Cookie:first,'X-HirePilot':'1'},body:vault}),env)
 assert.equal(save.status,200)
 const remove=body=>service.fetch(new Request(origin+'/api/account',{method:'DELETE',headers:{Origin:origin,Cookie:first,'X-HirePilot':'1','Content-Type':'application/json'},body:JSON.stringify(body)}),env)
 assert.equal((await remove({confirm:true,phrase:'NO'})).status,400)
 assert.equal((await remove({confirm:true,phrase:'DELETE',extra:'x'.repeat(2048)})).status,413)
 assert.equal(db.prepare('SELECT count(*) AS n FROM vaults WHERE owner=?').get('delete-owner').n,1)
 assert.equal((await remove({confirm:true,phrase:'DELETE'})).status,204)
 assert.equal(db.prepare('SELECT count(*) AS n FROM vaults WHERE owner=?').get('delete-owner').n,0)
 assert.equal(db.prepare('SELECT count(*) AS n FROM sessions WHERE owner=?').get('delete-owner').n,0)
 assert.equal((await service.fetch(new Request(origin+'/api/vault',{headers:{Origin:origin,Cookie:second,'X-HirePilot':'1'}}),env)).status,401)
})
test('scheduled public job refresh preserves good snapshots on provider failure',async t=>{
 const {refresh,refreshCrons}=await import('../hosting/cloudflare.mjs')
 const {db,env}=setup();t.after(()=>db.close())
 const old=global.fetch;t.after(()=>global.fetch=old)
 global.fetch=async()=>Response.json([{title:'Developer'}])
 await refresh(env,refreshCrons[0])
 const refreshed=db.prepare('SELECT count(*) AS n FROM boards').get().n
 assert.equal(refreshed,Math.ceil(globalThis.HirePilotBoards.length/refreshCrons.length))
 global.fetch=async()=>new Response(null,{status:503})
 await refresh(env,refreshCrons[0])
 assert.equal(db.prepare('SELECT count(*) AS n FROM boards').get().n,refreshed)
})
