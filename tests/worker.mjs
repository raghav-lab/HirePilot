import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const service=(await import(pathToFileURL(process.argv[2]))).default
const request=(path,options)=>service.fetch(new Request('https://localhost'+path,options))
const query=(provider,slug)=>request('/api/jobs',{method:'POST',headers:{'X-HirePilot':'1'},body:JSON.stringify({provider,slug})})
assert.match(await (await request('/')).text(),/dashboard.js/)
assert.equal((await request('/')).headers.get('cross-origin-opener-policy'),'same-origin-allow-popups')
assert.match((await request('/pdf.worker.min.mjs')).headers.get('content-type'),/javascript/)
assert.equal((await request('/api/jobs')).status,403)
assert.equal((await request('/api/jobs',{method:'POST',headers:{'X-HirePilot':'1'},body:JSON.stringify({provider:'lever',slug:'test',extra:'x'.repeat(8192)})})).status,413)
assert.equal((await query('lever','../x')).status,400)
assert.equal((await query('other','test')).status,400)
global.fetch=async(url,opts)=>{
 assert.equal(opts.redirect,'error')
 const jobs=[{id:1,title:'Developer',extra:'remove'}]
 return Response.json(url.includes('lever.co')?jobs:{jobs})
}
for(const p of ['lever','greenhouse','ashby'])assert.deepEqual(await (await query(p,'test')).json(),[{title:'Developer',id:1}])
assert.deepEqual(await (await query('ashby','mistral.ai')).json(),[{title:'Developer',id:1}])
console.log('Worker checks passed')
const store=new Map()
const env={BUCKET:{get:async k=>store.get(k),delete:async k=>store.delete(k),put:async(k,c,o)=>{
 const prev=store.get(k)
 if(prev&&prev.etag!==o.onlyIf.etagMatches)return null
 const item={etag:'v1',text:()=>c}
 store.set(k,item);return item
}}}
const call=(uid,body)=>service.fetch(new Request('https://localhost/api/vault',{headers:{'X-HirePilot':'1','oai-authenticated-user-id':uid},method:body?'POST':'GET',body}),env)
const body=JSON.stringify({cipher:JSON.stringify({v:1,data:'abc',iv:[],salt:[]}),revision:''})
assert.equal((await call('')).status,403)
assert.equal((await call('a',body)).status,200)
assert.equal((await call('a',body)).status,409)
assert.equal((await (await call('b')).json()).cipher,'')
assert.equal((await (await call('a')).json()).revision,'v1')
const invalid=await service.fetch(new Request('https://localhost/api/account',{method:'DELETE',headers:{'X-HirePilot':'1','oai-authenticated-user-id':'a','Content-Type':'application/json'},body:JSON.stringify({confirm:true,phrase:'no'})}),env)
assert.equal(invalid.status,400)
const oversized=await service.fetch(new Request('https://localhost/api/account',{method:'DELETE',headers:{'X-HirePilot':'1','oai-authenticated-user-id':'a','Content-Type':'application/json'},body:JSON.stringify({confirm:true,phrase:'DELETE',extra:'x'.repeat(2048)})}),env)
assert.equal(oversized.status,413)
const removed=await service.fetch(new Request('https://localhost/api/account',{method:'DELETE',headers:{'X-HirePilot':'1','oai-authenticated-user-id':'a','Content-Type':'application/json'},body:JSON.stringify({confirm:true,phrase:'DELETE'})}),env)
assert.equal(removed.status,204)
assert.equal((await (await call('a')).json()).cipher,'')
console.log('Account isolation and stale write tests passed')
