import assert from 'node:assert/strict'
import service from '../hosting/cloudflare.mjs'
import fs from 'node:fs'
const heroku=fs.readFileSync('.github/workflows/deploy-heroku.yml','utf8')
assert.match(heroku,/HIREPILOT_AUTH_MODE=google/)
assert.match(heroku,/GOOGLE_CLIENT_ID: \$\{\{ secrets\.GOOGLE_CLIENT_ID \}\}/)
assert.match(heroku,/GOOGLE_CLIENT_SECRET: \$\{\{ secrets\.GOOGLE_CLIENT_SECRET \}\}/)
assert.match(heroku,/HEROKU_APP_HOST: \$\{\{ vars\.HEROKU_APP_HOST \}\}/)
assert.match(heroku,/HEROKU_APP_ORIGIN: \$\{\{ vars\.HEROKU_APP_ORIGIN \}\}/)
assert.doesNotMatch(heroku,/herokuapp\.com/)
const conf=JSON.parse(fs.readFileSync('wrangler.jsonc'))
assert.equal(conf.assets.directory,'./web')
assert.equal(conf.triggers,undefined)
const manifest=JSON.parse(fs.readFileSync('extension/manifest.json','utf8'))
assert.equal(manifest.version,'0.8.0')
assert.deepEqual(manifest.host_permissions,['https://jobs.lever.co/*','https://job-boards.greenhouse.io/*','https://jobs.ashbyhq.com/*'])
assert.ok(manifest.permissions.includes('activeTab'))
assert.match(fs.readFileSync('extension/popup.html','utf8'),/Preview form · read only/)
assert.match(fs.readFileSync('web/autopilot.js','utf8'),/hpInstalled!=='0\.8'/)
assert.match(fs.readFileSync('web/automation.js','utf8'),/dataset\.hpInstalled==='0\.8'/)
assert.match(fs.readFileSync('hosting/build.py','utf8'),/HirePilot-0\.8\.0\.zip/)
assert.match(fs.readFileSync('hosting/service.mjs','utf8'),/HirePilot-0\.8\.0\.zip/)
assert.match(fs.readFileSync('extension-site.py','utf8'),/manifest\.json/)
assert.match(fs.readFileSync('hosting/service.mjs','utf8'),/a-zA-Z0-9\]\[a-zA-Z0-9\._-\]/)
assert.match(fs.readFileSync('server.py','utf8'),/A-Za-z0-9\]\[A-Za-z0-9\._-\]/)
const origin='https://demo.example.org'
const call=(path,options)=>service.fetch(new Request(origin+path,options),{ASSETS:{fetch:async r=>new Response('ok')}})
assert.equal((await call('/api/vault')).status,404)
const health=await service.fetch(new Request(origin+'/healthz'),{
 DB:{prepare(sql){assert.equal(sql,'SELECT 1 AS ready');return {first:async()=>({ready:1})}}},
 BOARD_CACHE:{get:async()=>null},ASSETS:{fetch:async r=>new Response('ok')},
})
assert.equal(health.status,200)
assert.match((await call('/')).headers.get('content-security-policy'),/gmail.googleapis.com/)
assert.equal((await call('/')).headers.get('cross-origin-opener-policy'),'same-origin-allow-popups')
const opt={method:'POST',body:JSON.stringify({provider:'lever',slug:'acme'}),headers:{Origin:origin,'X-HirePilot':'1'}}
assert.equal((await call('/api/jobs',{...opt,headers:{Origin:'https://other.example.org'}})).status,403)
assert.equal((await call('/api/jobs',{...opt,headers:{Origin:origin}})).status,403)
assert.equal((await call('/api/jobs',{...opt,body:JSON.stringify({slug:'../',provider:'lever'})})).status,400)
global.fetch=async(url,args)=>{assert.equal(new URL(url).hostname,'api.lever.co');return Response.json([{title:'Developer'}])}
assert.equal((await (await call('/api/jobs',opt)).json())[0].title,'Developer')
global.fetch=async url=>{assert.match(String(url),/job-board\/mistral\.ai\?includeCompensation=true/);return Response.json({jobs:[{title:'AI Engineer'}]})}
assert.equal((await (await call('/api/jobs',{...opt,body:JSON.stringify({slug:'mistral.ai',provider:'ashby'})})).json())[0].title,'AI Engineer')
const largeBody='['+' '.repeat(14000000)+']'
const cache=new Map([
 ['meta/ashby/openai.json',new Response(JSON.stringify({schema:1,fetched_at:Date.now()}))],
 ['boards/ashby/openai.json',new Response(largeBody)],
])
const cached=await service.fetch(new Request(origin+'/api/jobs',{...opt,body:JSON.stringify({provider:'ashby',slug:'openai'})}),{
 ASSETS:{fetch:async r=>new Response('ok')},
 BOARD_CACHE:{get:async key=>cache.get(key)||null},
})
assert.equal(cached.status,200)
assert.equal(cached.headers.get('x-hirepilot-cache'),'r2-hit')
assert.equal(await cached.text(),largeBody)
const staleCache=new Map([['meta/ashby/openai.json',new Response(JSON.stringify({schema:1,fetched_at:Date.now()-37*60*60*1000}))]])
global.fetch=async()=>Response.json([{title:'Fresh fallback'}])
const stale=await service.fetch(new Request(origin+'/api/jobs',{...opt,body:JSON.stringify({provider:'ashby',slug:'openai'})}),{
 ASSETS:{fetch:async r=>new Response('ok')},
 BOARD_CACHE:{get:async key=>staleCache.get(key)||null},
})
assert.equal(stale.headers.get('x-hirepilot-cache'),null)
assert.equal((await stale.json())[0].title,'Fresh fallback')
console.log('Cloudflare route checks passed')
