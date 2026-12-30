const $=id=>document.getElementById(id)
async function init(){
 const [t]=await chrome.tabs.query({active:true,currentWindow:true})
 const origin=new URL(t.url).origin
 const source=['http://127.0.0.1:9031','https://hirepilot-workspace-rc27.appreciativesycamore512.chatgpt.site'].includes(origin)
 const run=async(func,args=[])=>{
  const [active]=await chrome.tabs.query({active:true,currentWindow:true})
  if(t.id!==active.id||active.url!==t.url)throw Error('Page changed. Reopen the extension.')
  return (await chrome.scripting.executeScript({target:{tabId:t.id},func,args}))[0].result
 }
 $('reset').onclick=async()=>{await chrome.storage.session.clear();window.close()}
 $('info').textContent=origin
 if(source){
  $('preview').hidden=true
  $('fields').innerHTML='<label>Pair for <select id="minutes"><option value="15">15 minutes</option><option value="120">2 hours for approved batches</option></select></label>'
  $('go').textContent='Pair from My profile'
  $('go').onclick=async()=>{
   const minutes=Number($('minutes').value)===120?120:15
   let result=await run(duration=>{delete document.documentElement.dataset.hp;document.dispatchEvent(new CustomEvent('hirepilot-copy',{detail:duration}));const data=document.documentElement.dataset.hp;delete document.documentElement.dataset.hp;return data},[minutes])
   if(result){
    const expires=Date.now()+minutes*60000
    await chrome.storage.session.set({p:JSON.parse(result),pairedOrigin:origin,expires})
    await chrome.alarms.create('hp-expire',{when:expires})
    $('info').textContent='Paired for '+minutes+' minutes. Open a permitted application form.'}
   else $('info').textContent='Open My profile in an unlocked workspace and approve pairing.'
  };return
 }
 $('preview').hidden=false
 $('preview').onclick=async()=>{
  const button=$('preview');button.disabled=true
  try{
   const result=await run(attempt,[{},t.url,'','preview'])
   $('fields').replaceChildren()
   const summary=document.createElement('p')
   summary.textContent=result.state==='preview'?`${result.forms} form(s) · ${result.controls.length}${result.moreControls?'+':''} visible controls · ${result.nextSteps} Next/Continue button(s) · ${result.hasCaptcha?'CAPTCHA detected · ':''}${result.declaration?'declaration/consent detected · ':''}Read-only; no profile data shared.`:result.reason
   $('fields').append(summary)
   for(const field of result.controls){
    const item=document.createElement('div'),title=document.createElement('strong'),detail=document.createElement('small')
    title.textContent=field.label
    detail.textContent=[field.type,field.required?'required':'optional',field.accept?'accepts '+field.accept:'',field.multiple?'multiple files/options':'',field.options.length?'options: '+field.options.join(', '):''].filter(Boolean).join(' · ')
    item.append(title,detail);$('fields').append(item)
   }
   if(result.state==='preview'&&!result.controls.length){const empty=document.createElement('p');empty.textContent='No visible form fields on this page yet. Preview again after the employer page loads.';$('fields').append(empty)}
  }catch(e){$('fields').textContent='Preview unavailable. '+e.message}
  finally{button.disabled=false}
 }
 const {p,expires}=await chrome.storage.session.get(['p','expires'])
 if(!p||Date.now()>expires||!t.url.startsWith('https://')){
  $('info').textContent=t.url.startsWith('https://')?'Preview is read only. Pair from HirePilot before sharing saved profile fields.':'Preview requires an HTTPS page.';$('go').hidden=true;return
 }
 if(!['jobs.lever.co','job-boards.greenhouse.io','jobs.ashbyhq.com'].includes(new URL(t.url).hostname)){
  $('info').textContent='Preview is read only on this site. Profile filling is limited to the supported Lever, Greenhouse and Ashby hosts.';$('go').hidden=true;return
 }
 p.years=String(p.years??'')
 const words=(p.name||'').trim().split(/\s+/)
 if(words.length===2)[p.first,p.last]=words
 const {fields:rows}=await run(attempt,[Object.fromEntries(Object.keys(p).map(k=>[k,p[k]?'available':''])),t.url,'','scan'])
 $('info').textContent=origin+' · Check the domain. Choose fields to share. No automatic submission.'
 for(const x of rows){
  const l=document.createElement('label'),b=document.createElement('input')
  b.type='checkbox';b.value=x.i;l.append(b,' '+x.label+' → '+p[x.key]);$('fields').append(l)
 }
 $('go').textContent=rows.length?'Fill selected':'No supported blank fields';$('go').disabled=!rows.length
 $('go').onclick=async()=>{
  if(Date.now()>expires)throw Error('Pair again or reopen this page.')
  let selected=rows.filter(x=>document.querySelector('input[value="'+x.i+'"]').checked)
  if(!selected.length)return
  const {fields:done}=await run(attempt,[Object.fromEntries(selected.map(x=>[x.key,p[x.key]])),t.url,'','selected',selected])
  $('fields').replaceChildren();$('go').hidden=true;$('info').textContent=done.length+' fields filled. Review before submitting.'
 }
}
window.onunhandledrejection=()=>{$('info').textContent='Page unavailable or permission expired. Reopen the extension.'}
init()
