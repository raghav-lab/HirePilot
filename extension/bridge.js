document.documentElement.dataset.hpInstalled='0.8'
document.documentElement.dataset.hpPair='1'
document.addEventListener('hp-apply',async()=>{
 const el=document.documentElement
 const value=el.dataset.hpRequest
 if(!value)return
 const {url,title,id,resume}=JSON.parse(value)
 const cv=document.getElementById('attachCV')?.files?.[0]
 const reply=result=>{
  el.dataset.hpResult=JSON.stringify({id,result})
  document.dispatchEvent(new Event('hp-response'))
  delete el.dataset.hpResult
 }
 const stop=reason=>reply({state:'stopped',localCancel:true,reason})
 if(!confirm('Share the paired application profile including saved academic details and reusable answers'+(cv?' and '+cv.name:'')+' with '+url+' for '+title+'? HirePilot may click Next and submit a complete form.'))return stop('Cancelled before sharing.')
 try{
 let pdf=''
 if(cv){
  if(cv.size>3000000||!cv.name.toLowerCase().endsWith('.pdf'))return stop('Choose a PDF under 3 MB.')
  const u=new Uint8Array(await cv.arrayBuffer())
  if(String.fromCharCode(...u.slice(0,4))!=='%PDF')return stop('Invalid PDF.')
  for(let i=0;i<u.length;i+=16384)pdf+=String.fromCharCode(...u.slice(i,i+16384))
 }
 const response=await chrome.runtime.sendMessage({url,title,resume,pdf:btoa(pdf),task:'apply'})
 reply(response||{state:'unknown',reason:'Check the employer page before retrying.'})
 }catch{reply({state:'unknown',reason:'Connection lost. Check the employer page.'})}
})
document.addEventListener('hp-batch',async()=>{
 const el=document.documentElement
 const {cmd,items,limit,email,id,profile}=JSON.parse(el.dataset.hpBatch)
 let response
 try{
 let pdf=''
 if(cmd==='pair'){
  if(!profile||profile.email!==email||!profile.name)throw Error('Save your name and email first.')
  if(!confirm('Pair '+email+' for 2 hours? Share your saved contact, education, location, experience, links and reusable answers with HirePilot in this browser. Applications require separate approval.'))throw Error('Pairing cancelled.')
 }
 if(cmd==='start'){
  const check=await chrome.runtime.sendMessage({task:'queue',cmd:'pairStatus',email})
  if(!check?.paired)throw Error('Pair this profile first.')
  const file=document.getElementById('batchCV')?.files?.[0]
  if(!confirm('Approve '+items.length+' applications with your paired profile'+(file?' and '+file.name:'')+'? Chrome can submit these specific roles in the background until pairing expires.\n\n'+items.map(x=>x.title+' — '+x.url).join('\n')))throw Error('Cancelled before dispatch.')
  if(file){
   if(file.size>3000000)throw Error('Choose a PDF up to 3 MB.')
   const bytes=new Uint8Array(await file.arrayBuffer())
   for(let i=0;i<bytes.length;i+=16384)pdf+=String.fromCharCode(...bytes.slice(i,i+16384))
   pdf=btoa(pdf)
  }
 }
 response=await chrome.runtime.sendMessage({task:'queue',cmd,items,limit,email,pdf,profile:cmd==='pair'?profile:undefined})
 }catch(e){response={error:e.message}}
 el.dataset.hpBatchReply=JSON.stringify({id,response})
 document.dispatchEvent(new Event('hp-batch-result'))
 delete el.dataset.hpBatchReply
})
