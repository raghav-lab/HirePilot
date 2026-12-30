let googleCloud=false,hosted=location.hostname.endsWith('.chatgpt.site')
let remote='',syncError=false,ready=false,cloudData=''
async function cloud(payload){
 const res=await fetch('/api/vault',{method:payload?'POST':'GET',headers:{'X-HirePilot':'1'},body:payload?JSON.stringify(payload):undefined,cache:'no-store'})
 if(!res.ok)throw Error(res.status===409?'Account changed elsewhere. Keep a backup before reloading.':'Account storage unavailable. Try again later.')
 return res.json()
}
async function boot(){
 $('root').innerHTML='<div class=loading>Opening HirePilot…</div>'
 try{
 if(!hosted&&location.hostname!=='127.0.0.1'){
 const r=await fetch('/api/session',{headers:{'X-HirePilot':'1'},cache:'no-store'})
 if(r.ok&&r.headers?.get('content-type')?.includes('application/json')){
 const info=await r.json()
 if(info.accounts){
  if(!info.signedIn){$('root').innerHTML='<div class=loading><div class="panel pad stack"><h1>HirePilot</h1><p>Sign in or create your account with Google to open your private workspace.</p><a class="btn main" href="/auth/login">Continue with Google</a></div></div>';return}
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(info.accountId||''))throw Error()
  googleCloud=true;slot='hirepilot-v1:account:'+info.accountId
 }
 }else if(r.status&&r.status!==404)throw Error()
 }
 if(hosted){
 const data=await cloud()
 remote=data.revision;cloudData=data.cipher
 if(!googleCloud&&!remote&&localStorage.getItem(slot))cloudData=localStorage.getItem(slot)
 }
 ready=true;landing()
 }catch{$('root').innerHTML='<div class=loading>Could not reach private storage. '+btn('reload','Retry')+'</div>'}
}
function stored(){return hosted?cloudData:localStorage.getItem(slot)}
async function saveCipher(cipher){
 if(hosted){remote=(await cloud({revision:remote,cipher})).revision;cloudData=cipher}
 else localStorage.setItem(slot,cipher)
 revision=cipher
}
function landing(){
 const old=hasVault()
 $('root').innerHTML=`<div class=entry><div class=art><div class=brand>${plane}HirePilot</div><div class=tagline><div class=eyebrow>YOUR CAREER WORKSPACE</div><h1>Find your<br><em>next role.</em></h1><p>Discover openings that fit your skills, apply and follow every response in one place.</p></div><div class=caption>01 &nbsp; Discover &nbsp; / &nbsp; 02 &nbsp; Apply &nbsp; / &nbsp; 03 &nbsp; Track</div></div><div class=gate><div><div class=keymark>${icon('Lock')}</div><h1>${old?'Welcome back':'Create your profile'}</h1><p>${old?'Enter your passphrase to open your private workspace.':'Start with your name and an application email. You can import your resume next.'}</p><div id=inline></div><small>${googleCloud?'Google account · Encrypted on this device':hosted?'Signed in through ChatGPT · Encrypted account storage':'Local edition · Encrypted on this device'}</small></div></div></div>`
 vault()
 const form=$('f');$('inline').append(form);closeBox()
}
