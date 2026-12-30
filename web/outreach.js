let connected=null,mailBusy=false
function importPeople(){
 modal('Import recruiter lists','<p>Select both spreadsheets together. HirePilot reads contact columns across all tabs. Placement schedules and package estimates do not create jobs. Nothing is sent during import.</p>'+field('files','Recruiter sheets','','file','accept=".csv,.xlsx" multiple required')+btn('template:contacts','Get CSV template','Download')+'<small>Use only contacts you are authorized to contact. Conflicting employers stay blocked.</small>','Check files',async(_,form)=>{
 const sheets=[]
 for(const file of form.elements.files.files){
 if(file.size>5000000)throw Error('File exceeds 5 MB.')
 const data=/\.csv$/i.test(file.name)?[csv(await file.text())]:await officeFile(await file.arrayBuffer(),'contacts')
 for(const rows of data)sheets.push([file.name,rows])
 }
 const r=collectLists(sheets,db.contacts)
 if(!r.read)throw Error('No contact sheet found. Include Company Name and HR Email ID.')
 const conflicts=r.contacts.filter(c=>c.conflict).length
 modal('Review import','<div class=notice>'+r.read+' rows read · '+r.skipped+' invalid · '+r.duplicates+' duplicate rows</div><p>'+(r.contacts.length-db.contacts.length)+' new contacts. '+conflicts+' addresses have conflicting companies and will stay blocked.</p><p>Confirm these lists are suitable for individual recruitment inquiries. Contacts are saved in your encrypted workspace.</p>','Import contacts',()=>{db.contacts=r.contacts;finish();go(5)})
 })
}
function activeMailbox(capability='send'){
 const access=connected?.[capability]
 return Boolean(access&&access.until>Date.now()+30000&&connected.email===fold(db.profile.email))
}
function people(){
 const inbox=view===5
 const jobs=[...db.jobs,...suggestions.filter(j=>!db.jobs.some(k=>unique(k,j)))]
 const byCompany=new Map(),why=new Map()
 for(const j of jobs){
 const e=employer(j.company),reason=jobGate(j,db.profile)
 if(reason){why.set(e,reason);continue}
 if(!byCompany.has(e))byCompany.set(e,[])
 byCompany.get(e).push(j)
 }
 const all=db.contacts.map(c=>{
 const e=employer(c.company),candidates=byCompany.get(e)||[],matches=candidates.filter(j=>!guard(c,j,db))
 return {c,matches,reason:contactGate(c,db)||(matches.length?'':candidates.length?guard(c,candidates[0],db):why.get(e)||'No matching opening')}
 })
 const possible=all.filter(x=>x.matches.length)
 const firms=new Set(possible.map(x=>employer(x.c.company)))
 $('content').innerHTML=`<div class=stack><div class="welcome bar"><div><h1>${inbox?'Role-based outreach':'Recruiter directory'}</h1><p>${db.contacts.length} contacts · ${firms.size} companies with relevant openings</p></div><div class="row wrap">${btn('contacts','Import lists','Upload','main')}${btn('person','Add contact','Plus')}</div></div>
 <div class="panel pad stack"><div class=bar><h2>${inbox?'Review matches':'All contacts'}</h2><div class="row wrap">${btn('go:0','Discover roles','Search')}${btn('job','Add opening','Plus')}${btn('google',activeMailbox()?'Disconnect Gmail':'Connect Gmail','Mail')}</div></div>
 <p>${inbox?'Only contacts with the same employer, a relevant role and a matching skill appear here. Verify the listing and recipient before sending. One initial message per company in 30 days.':'Open a contact to record replies or opt-outs. The reason beside each contact explains whether outreach is available.'}</p>
 <div id=leadRefresh></div><div class=tools><input id=cq aria-label="Search contacts" placeholder="Search employer, role, name or email"><select id=segment aria-label="Contact status">${options(inbox?['Matches','Draft','Pending','Sent','Replied','Opted out']:['All','Matches','Blocked','Draft','Pending','Sent','Replied','Opted out'],'')}</select></div>
 <div id=totals class=muted></div><div id=contacts></div><div class=bar>${btn('prevpeople','Previous')}${btn('nextpeople','Next')}</div></div></div>`
 if(checking)$('leadRefresh').textContent='Employer search running. Results will update when finished.'
 let page=0
 function show(){
 const q=fold($('cq').value),s=$('segment').value
 const rows=all.filter(({c,matches,reason})=>(s==='All'||s==='Matches'&&matches.length||s==='Blocked'&&reason||c.state===s)&&fold([c.company,c.email,c.name,reason,...matches.map(x=>x.role)].join(' ')).includes(q))
 page=Math.max(0,Math.min(page,Math.ceil(rows.length/30)-1))
 $('totals').textContent=rows.length+' results · Page '+(page+1)+' of '+Math.max(1,Math.ceil(rows.length/30))
 $('contacts').innerHTML=rows.slice(30*page,30*page+30).map(({c,matches,reason})=>'<div class="bar lead"><button class="bare who" data-a="person:'+esc(c.id)+'">'+mark(c.company)+'<span>'+esc(c.company)+'<small>'+esc(c.name||'Hiring team')+' · '+esc(c.email)+'</small></span></button>'+(matches.length?btn('draft:'+c.id,matches[0].role+(matches.length>1?' +'+(matches.length-1):''),'Mail','mini'):tag(reason,'gray'))+'</div>').join('')||'<div class=empty><h3>'+(db.contacts.length?'No contacts in this view':'Bring your recruiter lists')+'</h3><p>Save a current job with its description and official URL. Make sure your profile lists the relevant skills and role. Contacts shows why others are blocked.</p>'+btn('go:4','View directory')+'</div>'
 }
 $('cq').oninput=$('segment').onchange=()=>{page=0;show()}
 document.querySelector('[data-a=prevpeople]').onclick=()=>{page--;show()}
 document.querySelector('[data-a=nextpeople]').onclick=()=>{page++;show()}
 show()
}
function person(id){
 const c=db.contacts.find(c=>c.id===id)||{}
 const existing=!!id
 modal(existing?c.company:'Add recruiter',(existing?'<p>'+esc(c.email)+' · '+esc(c.source||'Private contact')+'</p>'+tag(contactGate(c,db)||'Check role matches'):field('company','Company','','text','required')+field('email','Recruitment email','','email','required'))+field('name','Name',c.name)+field('notes','Notes',c.notes,'area')+field('state','Status',c.state||'New',[c.state||'New','Sent','Replied','Opted out'].filter((x,i,a)=>a.indexOf(x)===i))+(!contactGate(c,db)&&existing?btn('draft:'+id,'Review matching roles','Mail'):'')+'<small>Opt-outs permanently suppress outreach in this workspace.</small>','Save contact',x=>{
 if(!existing){
 const r=collectLists([['Manual',[['company','email','name'],[x.company,x.email,x.name]]]],db.contacts)
 if(r.contacts.length===db.contacts.length)throw Error('Invalid or duplicate address.')
 Object.assign(c,r.contacts.at(-1));db.contacts.push(c)
 }
 if(c.state==='Opted out'&&x.state!==c.state)throw Error('This address is suppressed.')
 if(x.state==='Opted out')(db.blocked??=[]).push(c.email)
 if(c.state!==x.state){
  c.date=today()
  const linked=(db.outbox||[]).filter(r=>r.email===c.email&&employer(r.company)===employer(c.company)&&(!c.draftURL||r.job===c.draftURL))
  if(x.state==='Sent'){
   const pending=linked.filter(r=>r.state==='Pending').sort((a,b)=>b.time-a.time)[0]
   if(pending)pending.state='Sent'
  }
  if(x.state==='Replied')for(const message of linked.filter(r=>r.state==='Sent')){
   message.state='Replied';message.replyAt=Date.now()
  }
 }
 Object.assign(c,{state:x.state,name:x.name,notes:x.notes});finish()
 })
}
function draft(id,chosen){
 const c=db.contacts.find(c=>c.id===id)
 const list=[...db.jobs,...suggestions.filter(j=>!db.jobs.some(k=>unique(k,j)))].filter(j=>!guard(c,j,db))
 if(!list.length)throw Error('No eligible company and role match. Check Contacts for the reason.')
 const j=list.find(k=>k.id===chosen)||list.find(k=>k.url===c.draftURL)||list[0],p=db.profile
 const hit=match(j).hit.slice(0,4).join(', ')
 const subject='Interest in '+j.role+' at '+j.company+(j.ref?' ('+j.ref+')':'')
 const note=c.draftURL===j.url?c.note:p.intro
 modal('Review outreach','<p>'+esc(c.company)+' · '+esc(c.email)+'</p><select id=chooseJob aria-label="Matched job">'+list.map(o=>'<option value="'+esc(o.id)+'" '+(j.id===o.id?'selected':'')+'>'+esc(o.role+' · '+o.location)+'</option>').join('')+'</select><a href="'+esc(j.url)+'" rel="noopener noreferrer" target="_blank">Check employer listing ↗</a><div class=notice>'+esc(subject)+'<br>'+esc(cash(j))+' · '+esc(hit)+'</div>'+field('note','Relevant project or experience',note||'','area','maxlength=550')+'<pre id=letter></pre><label class=row><input type=checkbox id=verified>I checked that this job is open, I meet the requirements, and this recruiter handles this role and accepts inquiries.</label><small>Check the email domain and recruiting instructions. No automatic follow-ups.</small><div class="row wrap">'+btn('compose:'+id,'Open email app','Mail')+(activeMailbox()?btn('sendone:'+id,'Send via Gmail','Send','main'):btn('google','Connect Gmail','Mail'))+'</div>','Save draft',x=>{c.note=x.note;c.draftURL=j.url;c.state='Draft';finish()})
 const form=$('f')
 form.dataset.job=j.id
 $('chooseJob').onchange=e=>draft(id,e.target.value)
 form.elements.note.oninput=()=>{$('letter').textContent=message(c,j,form.elements.note.value).body}
 form.elements.note.oninput()
}
function message(c,j,note){
 const p=db.profile
 return {subject:('Interest in '+j.role+' at '+j.company+(j.ref?' ('+j.ref+')':'')).replace(/[\r\n]+/g,' '),body:['Hello '+(c.name||'Hiring team')+',','I’m '+p.name+(p.college?', a student at '+p.college:'')+'. '+(j.status==='Applied'?'I applied for ':'I’m interested in ')+j.role+' at '+j.company+'. My experience includes '+match(j).hit.slice(0,4).join(', ')+'.',note.trim(),'Could you let me know whether this opening is suitable for my background?',j.url,urlok(p.github)?p.github:'','Thank you,\n'+p.name+'\n'+p.email].filter(Boolean).join('\n\n')}
}
function gmailSetup(metadata=false){
 const capability=metadata?'metadata':'send'
 if(activeMailbox(capability)){
  delete connected[capability]
  if(!connected.send&&!connected.metadata)connected=null
  closeBox();render();toast('Local Gmail token cleared.');return
 }
 if(!validMail(db.profile.email))throw Error('Save your application email under My profile.')
 modal(metadata?'Connect read-only Gmail sync':'Connect Gmail sending','<p>Use a Google OAuth Web client ID for '+esc(location.origin)+'. Add this origin to your client settings. Never enter a password or client secret here.</p>'+field('client','OAuth Web client ID',db.client||'','text','required')+(metadata?'<p>This grants read-only access to message headers. HirePilot checks the latest 100 inbox message headers and tracked threads; it never reads email bodies or sends mail in this mode. Matching messages become review suggestions only.</p>':'<p>This lets HirePilot send one email only after you review and confirm its recipient and content. It does not read your inbox in this mode. Authorization stays in memory until expiry or reload.</p>'),'Continue with Google',async x=>{
 const id=x.client.trim()
 if(!/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(id))throw Error('Use the Web client ID ending in .apps.googleusercontent.com.')
 db.client=id;persist()
 if(!window.google?.accounts?.oauth2){
 await new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.onload=ok;s.onerror=()=>no(Error('Google identity service could not load.'));document.head.append(s)})
 }
 modal('Authorize Gmail',(metadata?'<p>Only read-only message headers are requested. Email content is not requested.</p>':'<p>Only the Gmail send scope is requested. Inbox read access is not requested.</p>')+'<p>Choose '+esc(db.profile.email)+' in the Google popup. Only authorize an OAuth client you control.</p>','Choose Google account',()=>new Promise((resolve,reject)=>{
 const required=metadata?'https://www.googleapis.com/auth/gmail.metadata':'https://www.googleapis.com/auth/gmail.send'
 google.accounts.oauth2.initTokenClient({client_id:id,scope:required+' https://www.googleapis.com/auth/userinfo.email',include_granted_scopes:false,error_callback:()=>reject(Error('Authorization cancelled or blocked.')),callback:async t=>{
 try{
 if(t.error||!t.access_token)throw Error('Access was not granted.')
 if(!String(t.scope||'').split(/\s+/).includes(required))throw Error('Google did not grant the requested Gmail scope.')
 const res=await fetch('https://www.googleapis.com/oauth2/v2/userinfo',{headers:{Authorization:'Bearer '+t.access_token},redirect:'error',credentials:'omit'})
 const user=await res.json()
 if(!res.ok||!user.verified_email||fold(user.email)!==fold(db.profile.email))throw Error('Choose the verified account matching your profile email.')
 const email=fold(user.email)
 if(connected?.email!==email)connected={email}
 connected[capability]={token:t.access_token,until:Date.now()+Number(t.expires_in)*1000}
 closeBox();render();toast(metadata?'Read-only email sync connected.':'Gmail sending connected. Review a message before sending.');resolve()
 }catch(e){reject(e)}
 }}).requestAccessToken({prompt:'select_account'})
 }))
 })
}
const base64text=s=>btoa(Array.from(new TextEncoder().encode(s),x=>String.fromCharCode(x)).join(''))
function rawMail(from,to,subject,body){
 if(!validMail(from)||!validMail(to)||/[\r\n]/.test(subject))throw Error('Check message headers.')
 const words=Array.from(subject).reduce((a,x)=>{if(new TextEncoder().encode(a.at(-1)+x).length>42)a.push('');a[a.length-1]+=x;return a},[''])
 const raw=['From: '+from,'To: '+to,'Subject: '+words.map(w=>'=?UTF-8?B?'+base64text(w)+'?=').join('\r\n '),'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',base64text(body).match(/.{1,76}/g).join('\r\n')].join('\r\n')
 return base64text(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
async function deliver(id,direct){
 if(!key||mailBusy||syncError)throw Error('Unlock your workspace and resolve pending saves first.')
 const f=$('f'),c=db.contacts.find(x=>x.id===id),j=[...db.jobs,...suggestions].find(x=>x.id===f.dataset.job)
 const reason=guard(c,j,db)
 if(reason)throw Error(reason)
 if(!$('verified').checked||$('chooseJob').value!==j.id)throw Error('Check the employer listing and recruiter before continuing.')
 const {subject,body}=message(c,j,f.elements.note.value)
 if($('letter').textContent!==body)throw Error('Draft changed. Reopen to review.')
 if(direct&&!activeMailbox('send'))throw Error('Connect Gmail sending first.')
 if(!confirm((direct?'Send now from '+connected.email+' to ':'Open a draft for ')+c.email+' for '+j.role+' at '+j.company+'?'))return
 mailBusy=true
 try{
 const entry={company:employer(c.company),email:c.email,job:j.url,time:Date.now(),method:direct?'Gmail':'Mail app',state:'Pending'}
 ;(db.outbox??=[]).push(entry)
 c.state='Pending';c.date=today();c.note=f.elements.note.value;c.draftURL=j.url
 if(!db.jobs.includes(j))db.jobs.unshift(j)
 persist();closeBox();render()
 await saveQueue
 if(syncError)throw Error('Save failed. Nothing was sent.')
 if(!direct){
 location.href='mailto:'+encodeURIComponent(c.email).replace('%40','@')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)
 toast('Pending. Mark Sent in Contacts only after sending.');return
 }
 if(!activeMailbox('send')||contactGate({...c,state:'New'},db)||c.state!=='Pending'||entry.email!==c.email||entry.job!==j.url||jobGate(j,db.profile)||employer(j.company)!==entry.company)throw Error('Details changed. Review the pending entry.')
 const raw=rawMail(connected.email,c.email,subject,body)
 const res=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',credentials:'omit',redirect:'error',headers:{Authorization:'Bearer '+connected.send.token,'Content-Type':'application/json'},body:JSON.stringify({raw}),signal:AbortSignal.timeout(30000)})
 const answer=await res.json()
 if(!res.ok||!answer.id)throw Error('Missing confirmation')
 entry.thread=answer.threadId||'';entry.reference=answer.id;entry.state='Sent';if(c.state==='Pending')c.state='Sent'
 persist();render();toast('Gmail accepted one message.')
 }catch(e){toast('No confirmed send. Check Gmail Sent and the Pending list before taking further action.')}
 finally{mailBusy=false}
}
