'use strict'
function roleDraft(j,p){
 const m=evaluate(j,p)
 const ordered=[...m.hit,...parts(p.skills).filter(s=>!m.hit.map(fold).includes(s))]
 const projects=(p.projects||'').split('\n').filter(Boolean).sort((a,b)=>skills(b).filter(x=>m.hit.includes(x)).length-skills(a).filter(x=>m.hit.includes(x)).length)
 return [p.name,[p.email,p.phone,p.linkedin,p.github].filter(Boolean).join(' · '),'Target role · '+j.role+' at '+j.company,p.intro,
 ordered.length?'SKILLS\n'+ordered.join(', '):'',
 projects.length?'PROJECTS\n'+projects.join('\n'):'',
 p.achievements?'ACHIEVEMENTS\n'+p.achievements:'',
 p.college?'EDUCATION\n'+[p.college,p.specialization,p.year,p.cgpa?'CGPA '+p.cgpa+'/10':''].filter(Boolean).join(' · '):''].filter(Boolean).join('\n\n')
}
function openStudio(j){
 const p=db.profile,m=match(j)
 modal('Application studio','<h3>'+esc(j.company+' · '+j.role)+'</h3><p>Verify every line. Missing keywords are excluded from the draft. '+esc(m.gap.join(', '))+'</p>'+field('resumeDraft','Editable resume',j.resumeDraft||roleDraft(j,p),'area','maxlength=16000')+field('question','Employer question',j.question||'','area','maxlength=800')+field('answer','Your answer',j.answer||'','area','maxlength=4000')+'<div class="row wrap">'+btn('evidence:'+j.id,'Suggest evidence','Search')+(local?btn('compose:'+j.id,'Draft with local AI','Zap')+btn('rewrite:'+j.id,'Tailor resume with local AI','Zap'):'')+btn('resumeText','Download text','Download')+btn('printCV','Print or save PDF','FileText')+'</div><small>Drafts require review. Optional local AI uses Ollama on your computer. No answer is sent automatically.</small>','Save drafts',x=>{
 Object.assign(j,{resumeDraft:x.resumeDraft,question:x.question,answer:x.answer});finish()
 })
}
function evidence(question,p){
 const words=new Set(fold(question).match(/[a-z0-9+#]{3,}/g)||[])
 const items=[p.projects,p.automation,p.achievements,p.intro].filter(Boolean).flatMap(t=>t.split('\n')).filter(Boolean)
 const rank=t=>[...words].filter(w=>fold(t).includes(w)).length
 return items.filter(rank).sort((a,b)=>rank(b)-rank(a)).slice(0,3).join('\n')
}
function senderAddress(s){
 const m=String(s).trim().match(/^(?:[^<>]*<)?([^<>\s]+@[^<>\s]+)>?$/)
 return m?fold(m[1]):''
}
function threadSignal(messages,mail){
 let sent=false,last=0,interview=false
 for(const m of messages){
 const h=k=>m.payload?.headers?.find(x=>fold(x.name)===k)?.value||''
 if(m.labelIds?.includes('SENT'))sent=true
 else if(sent&&senderAddress(h('from'))===fold(mail)&&!m.labelIds?.some(k=>['SPAM','TRASH','DRAFT'].includes(k))){
 last=Math.max(last,Number(m.internalDate)||0)
 if(/\b(interview|screening|assessment)\b/i.test(h('subject')))interview=true
 }
 }
 return last?{last,interview}:null
}
async function checkReplies(){
 if(!activeMailbox('metadata'))return gmailSetup(true)
 const mailbox=connected,session=connected.metadata,rows=(db.outbox||[]).filter(x=>x.thread&&x.state==='Sent')
 let failed=0,count=0
 for(const r of rows.sort((a,b)=>(a.checked||0)-(b.checked||0)).slice(0,25)){
 if(!key||mailbox!==connected||connected.metadata!==session||!activeMailbox('metadata'))break
 try{
 const res=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/threads/'+encodeURIComponent(r.thread)+'?format=metadata&metadataHeaders=From&metadataHeaders=Subject',{headers:{Authorization:'Bearer '+session.token},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)})
 if(!res.ok)throw Error()
 const hit=threadSignal((await res.json()).messages,r.email)
 if(session!==connected||!key)break
 r.checked=Date.now()
 if(!hit)continue
 const c=db.contacts.find(c=>c.email===r.email)
 if(c?.state==='Sent')c.state='Replied'
 r.state='Replied';r.replyAt=hit.last;r.interview=hit.interview;count++
 }catch{failed++}
 }
 persist();if(view===8)batchProgress()
 toast(count+' new reply signals · '+failed+' unavailable · '+Math.min(rows.length,25)+' tracked threads selected')
}
function companyHeaderMatch(job,from,subject){
 const compact=value=>fold(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'')
 const stop=new Set(['the','and','for','inc','ltd','limited','private','pvt','company','corporation','group','technology','technologies','software','systems','solutions','labs','international','health'])
 const subjectKey=compact(subject),fromKey=compact(from),email=senderAddress(from),domain=compact(email.split('@')[1]?.split('.')[0]||'')
 const company=compact(job.company)
 if(company.length>=4&&(subjectKey.includes(company)||domain.includes(company)||fromKey.includes(company)))return true
 const words=fold(job.company).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(word=>word.length>=4&&!stop.has(word))
 return words.length>1&&words.every(word=>subjectKey.includes(word)||domain.includes(word)||fromKey.includes(word))
}
function emailSignal(subject){
 if(/\b(offer letter|offer of employment|employment offer)\b/i.test(subject))return 'Possible offer'
 if(/\b(assessment|coding challenge|online test|technical test)\b/i.test(subject))return 'Assessment update'
 if(/\b(interview|phone screen|screening round|technical round)\b/i.test(subject))return 'Interview update'
 if(/\b(application (?:received|submitted|confirmation)|thank you for applying|we received your application)\b/i.test(subject))return 'Application confirmation'
 return 'Recruiting update'
}
async function syncApplicationMail(){
 if(!key||syncError)throw Error('Unlock your workspace and resolve pending saves first.')
 if(!activeMailbox('metadata'))return gmailSetup(true)
 const mailbox=connected,session=connected.metadata,known=new Set(db.mailSync?.messageIds||[])
 const headers={Authorization:'Bearer '+session.token}
 const listResponse=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=INBOX&maxResults=100',{headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)})
 if(!listResponse.ok)throw Error('Gmail could not list recent inbox message headers. Reconnect email sync and retry.')
 const listed=await listResponse.json(),messages=Array.isArray(listed.messages)?listed.messages:[]
 const pending=messages.filter(item=>item?.id&&!known.has(item.id)),records=[],readIds=[],failures=[]
 let cursor=0
 async function next(){
  while(cursor<pending.length){
   const item=pending[cursor++]
   try{
    const response=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/'+encodeURIComponent(item.id)+'?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date',{headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!response.ok)throw Error()
    const message=await response.json();readIds.push(item.id)
    if(message.labelIds?.some(label=>['SENT','SPAM','TRASH','DRAFT'].includes(label)))continue
    const fields=message.payload?.headers||[],header=name=>fields.find(value=>fold(value.name)===fold(name))?.value||''
    const from=header('From'),subject=header('Subject').slice(0,240),date=Number(message.internalDate)
    if(!date||Date.now()-date>90*86400000||date>Date.now()+300000)continue
    const address=senderAddress(from)
    if(!address||address===fold(db.profile.email))continue
    let matches=db.jobs.filter(job=>job.status!=='Archived'&&job.status!=='Withdrawn'&&companyHeaderMatch(job,from,subject))
    if(matches.length>1){
     const role=matches.filter(job=>fold(subject).includes(fold(job.role)))
     if(role.length===1)matches=role;else continue
    }
    const job=matches[0]
    if(!job)continue
    const started=Date.parse(job.attempt?.time||job.applied||'')
    if(Number.isFinite(started)&&date<started-86400000)continue
    records.push({messageId:message.id||item.id,threadId:message.threadId||item.threadId||'',jobId:job.id,company:job.company,from:address,subject,date,signal:emailSignal(subject)})
   }catch{failures.push(item.id)}
  }
 }
 await Promise.all(Array.from({length:5},next))
 if(!key||mailbox!==connected||connected.metadata!==session)throw Error('Email connection changed before sync finished.')
 const old=db.mailSuggestions||[],oldIds=new Set(old.map(item=>item.messageId))
 db.mailSuggestions=[...records.filter(item=>!oldIds.has(item.messageId)),...old].slice(0,100)
 db.mailSync={checkedAt:Date.now(),scanned:readIds.length,matches:records.length,failed:failures.length,messageIds:[...known,...readIds].slice(-500)}
 persist();if(view===8)batchProgress()
 toast(records.length+' employer email headers matched · '+failures.length+' unavailable · no application stages changed')
 return db.mailSync
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-a]');if(!b||!key)return
 const [a,id]=b.dataset.a.split(':'),j=db.jobs.find(x=>x.id===id),form=$('f')
 try{
 if(a==='followDraft')followDraft(+id)
 if(a==='mailRead')gmailSetup(true)
 if(a==='mailSync')await syncApplicationMail()
 if(a==='replies')await checkReplies()
 if(a==='followSend')await sendFollowup(+id)
 if(a==='followSent')updateFollowup(+id,true)
 if(a==='followClear')updateFollowup(+id,false)
 if(a==='studio'&&j)openStudio(j)
 if(a==='resumeText')download('resume.txt',form.elements.resumeDraft.value)
 if(a==='printCV'){
  const el=document.createElement('article');el.id='printableCV';el.textContent=form.elements.resumeDraft.value
  document.body.append(el);try{window.print()}finally{el.remove()}
 }
 if(['compose','rewrite','evidence'].includes(a)&&j){
 const q=form.elements.question.value.trim(),dest=a==='rewrite'?form.elements.resumeDraft:form.elements.answer
 if(a!=='rewrite'&&!q)throw Error('Enter the employer question first.')
 if(a==='evidence'){
 const hit=evidence(q,db.profile)
 if(!hit)throw Error('No matching evidence found. Add verified project details in My profile.')
 dest.value=hit;return
 }
 if(!local)return
 const text=JSON.stringify({question:q,role:j.role,company:j.company,posting:j.desc?.slice(0,2500),facts:form.elements.resumeDraft.value.slice(0,10000)})
 const before=dest.value
 b.disabled=true
 const result=await api('draft',{body:JSON.stringify({mode:a,text}),signal:AbortSignal.timeout(95000)})
 if(form===$('f')&&key&&dest.value===before)dest.value=result.text
 }
 }catch(err){error(a==='compose'||a==='rewrite'?Error('Local AI unavailable. Check Ollama and llama3.2:1b. Your draft was preserved.'):err)}
 finally{if(['compose','rewrite'].includes(a))b.disabled=false}
})
function followTarget(r,d,now=Date.now()){
 if(!r||r.state!=='Sent'||r.followDraft||r.replyAt||now-r.time<7*86400000||now-r.time>30*86400000)return
 if(r.thread&&(!r.checked||now-r.checked>3600000))return
 const c=d.contacts.find(x=>x.email===r.email),j=d.jobs.find(x=>x.url===r.job)
 if(!c||c.state!=='Sent'||!j||r.company!==employer(j.company)||employer(c.company)!==r.company||contactGate({...c,state:'New'},d)||jobGate(j,d.profile))return
 return {c,j}
}
function followDraft(i){
 const r=db.outbox[i],target=followTarget(r,db)
 if(!target)throw Error('Check reply status and eligibility again.')
 const {c,j}=target
 modal('Follow up with '+c.company,'<p>'+esc(c.email)+' · '+esc(j.role)+'</p><p>Verify the opening is current and no reply or opt-out has arrived. You can open a mail-app draft or send once through an active Gmail connection.</p>'+field('body','Follow-up','Hello '+(c.name||'Hiring team')+',\n\nI wanted to follow up on my message about the '+j.role+' position at '+j.company+'. Is the team still considering applicants for this role?\n\nThank you,\n'+db.profile.name,'area','required maxlength=1200')+'<div class="row wrap">'+(activeMailbox('send')?btn('followSend:'+i,'Send via Gmail','Send','main'):btn('google','Connect Gmail','Mail'))+'</div><small>When a mail-app draft opens, confirm here only after sending it. Check Gmail Sent before clearing an uncertain send.</small>','Open mail draft',async x=>{
 if(!followTarget(r,db)||syncError)throw Error('Refresh reply status before drafting.')
 r.followDraft=Date.now();r.followupState='Draft opened';persist();await saveQueue
 if(syncError)throw Error('Save failed. Check the workspace.')
 closeBox();batchProgress()
 location.href='mailto:'+encodeURIComponent(c.email).replace('%40','@')+'?subject='+encodeURIComponent(('Following up on '+j.role).replace(/[\r\n]/g,''))+'&body='+encodeURIComponent(x.body)
 })
}
async function sendFollowup(i){
 if(!key||mailBusy||syncError)throw Error('Unlock your workspace and resolve pending saves first.')
 const r=db.outbox[i],target=followTarget(r,db)
 if(!target)throw Error('Check reply status and eligibility again.')
 if(!activeMailbox('send'))return gmailSetup(false)
 const {c,j}=target,form=$('f'),body=String(form?.elements.body?.value||'').trim()
 if(!body||body.length>1200)throw Error('Review the follow-up text first.')
 if(!confirm('Send one follow-up from '+connected.email+' to '+c.email+' for '+j.role+' at '+j.company+'?'))return
 const mailbox=connected,access=connected.send
 mailBusy=true
 try{
  r.followDraft=Date.now();r.followupState='Pending';persist();await saveQueue
  if(syncError||!key||connected!==mailbox||connected.send!==access)throw Error()
  if(c.state!=='Sent'||contactGate({...c,state:'New'},db)||jobGate(j,db.profile)||employer(j.company)!==r.company)throw Error()
  const subject=('Following up on '+j.role+' at '+j.company).replace(/[\r\n]/g,'')
  const response=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',credentials:'omit',redirect:'error',headers:{Authorization:'Bearer '+access.token,'Content-Type':'application/json'},body:JSON.stringify({raw:rawMail(mailbox.email,c.email,subject,body)}),signal:AbortSignal.timeout(30000)})
  const answer=await response.json()
  if(!response.ok||!answer.id)throw Error()
  r.followupState='Sent';r.followupSent=Date.now();r.thread=answer.threadId||r.thread||'';r.reference=answer.id;r.method='Gmail';r.checked=0
  persist();closeBox();render();toast('Gmail accepted one follow-up.')
 }catch{
  persist();throw Error('No confirmed follow-up. Check Gmail Sent before retrying.')
 }finally{mailBusy=false}
}
function updateFollowup(i,sent){
 const r=db.outbox[i]
 if(!r?.followDraft||!['Draft opened','Pending'].includes(r.followupState))return
 if(sent){r.followupState='Sent';r.followupSent=Date.now()}
 else if(!confirm('Clear this follow-up only after confirming in your mail app that it was not sent?'))return
 else{delete r.followDraft;delete r.followupState}
 persist();batchProgress();toast(sent?'Follow-up marked sent.':'Unsent follow-up cleared.')
}
