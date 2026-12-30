const sources=HirePilotBoards
const sourcePriorities=new Map(sources.map(x=>[x.company,x.priority]))
let suggestions=[],checking=false,checked=0,missing=[],seenAt=''
const autoSearchDay=86400000
let lastSearchAt=0
function autoSearchDue(last,now=Date.now()){return !last||now-last>=autoSearchDay}
function roleLocation(j,p){
 const loc=parts(p.locations),value=norm(j.location)
 if(!loc.length)return 'unknown'
 const geo=loc.filter(x=>!['remote','work from home','hybrid','onsite','on-site'].includes(x))
 if(geo.some(x=>locationMatches(value,x)))return 'matched'
 if(!loc.includes('remote')||!/(?:\bremote\b|\bworldwide\b)/i.test(value))return 'outside'
 if(/^(?:remote[ ,–—:-]*)?(?:worldwide|global|anywhere|anywhere in the world)(?:[ ,–—:-]*remote)?$/i.test(value))return 'matched'
 if(!geo.length||/^(?:remote|remote[ ,–—:-]+multiple locations|remote[ ,–—:-]+unspecified)$/i.test(value))return 'unknown'
 return 'outside'
}
function recommended(j,p){
 if(j.type!=='Full-time'||!urlok(j.url))return false
 if(+p.years<3&&/\b(senior|sr|lead|principal|staff|manager|director|architect|head|iii|iv)\b/i.test(j.role))return false
 if(/\b(intern(ship)?|contractor|part.time|freelance|temporary)\b/i.test(j.role))return false
 const min=j.desc.match(/\b(\d{1,2})(?:\s*(?:-|–|—|to)\s*\d{1,2})?\s*\+?\s*(?:years|yrs)\s+(?:of\s+)?(?:professional |relevant |work |industry |software development )?experience/i)
 if(min&&+min[1]>+p.years)return false
 const batches=graduationBatches(j.batch||j.role+' '+j.desc)
 if(batches.length&&p.year&&!batches.includes(+p.year))return false
 const roles=parts(p.roles)
 const title=fold(j.role)
 if(roles.length&&!roles.some(x=>title.includes(x)||x==='software engineer'&&/\bsde\b|software development engineer|engineer i\b/.test(title)))return false
 if(roleLocation(j,p)==='outside')return false
 return !(+j.pay&&+j.pay<+p.ctc)
}
function discoveryRank(j,p){
 let rank=evaluate(j,p).score??0
 const text=[j.batch,j.role,j.desc].join(' ')
 const batches=graduationBatches(text)
 if(p.year&&batches.includes(+p.year))rank+=28
 if(/\b(fresher|graduate|new grad|early career|entry.level|campus hire|university hire)\b/i.test(text))rank+=8
 const india=locationMatches(j.location,'India')
 if(india)rank+=12
 if(india&&String(sourcePriorities.get(j.company)||'').startsWith('india_'))rank+=5
 return rank
}
async function findMatches(){
 if(checking||!key)return
 lastSearchAt=Date.now()
 checking=true;suggestions=[];checked=0;missing=[];refreshCards()
 const todo=sources.slice()
 async function next(){
 while(todo.length){
 const {provider,slug,company}=todo.shift()
 try{
 const jobs=await loadBoard({provider,slug,where:'',title:''},true)
 for(const j of jobs){
 j.company=company
 if(recommended(j,db.profile)&&!db.jobs.some(x=>x.status!=='Saved'&&unique(j,x))&&!suggestions.some(x=>unique(j,x)))suggestions.push(j)
 }
 }catch{missing.push(company)}
 checked++;refreshCards()
 }
 }
 try{await Promise.all([next(),next(),next(),next()])}finally{
 checking=false;seenAt=new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});refreshCards();if($('leadRefresh'))$('leadRefresh').innerHTML=btn('go:'+view,'Refresh contact matches','RefreshCw','mini')
 }
}
function refreshCards(){
 if(view===8)updateMatching()
 if(!$('overview'))return
 const row=j=>({id:j.id,company:j.company,title:j.role,location:j.location,pay:cash(j),fit:match(j).score,skills:match(j).hit,auto:autoURL(j),status:j.attempt&&j.attempt.state!=='confirmed'?j.attempt.state:j.status,reason:j.attempt?.reason||j.notes||'',date:j.applied||'',follow:j.follow||''})
 const live=suggestions.filter(j=>!db.jobs.some(k=>unique(k,j))).sort((a,b)=>discoveryRank(b,db.profile)-discoveryRank(a,db.profile))
 window.HireOverview.render($('overview'),{name:db.profile.name||'',today:today(),checking,checked,missing,total:sources.length,seenAt,
  live:live.map(row),saved:db.jobs.filter(j=>j.status==='Saved').map(row),applied:db.jobs.filter(applied).map(row),reviews:db.jobs.filter(needs).map(row),
  contacts:db.contacts.length,emails:db.contacts.filter(x=>['Sent','Replied'].includes(x.state)).length})
}
function handleCard(a,id){
 const j=suggestions.find(j=>j.id===id)
 if(!j)return
 const tracked=db.jobs.find(x=>unique(x,j))
 if(tracked)return job(tracked.id)
 if(a==='inspect'||a==='launch'){
 const m=match(j)
 modal(j.role,(autoURL(j)?'<div class=notice>Auto-apply opens '+esc(new URL(j.url).hostname)+' and can share matching contact, education, location and reusable answers. It may advance through steps and submit immediately if the form is complete. Only continue if automation is allowed and you have verified the role.</div><label>Optional resume PDF · up to 3 MB<input type=file id=attachCV accept=".pdf"></label>'+btn('autoapply:'+j.id,'Fill & submit if complete','Send','main'):'')+'<h3>'+esc(j.company+' · '+j.location)+'</h3><p>'+esc(cash(j))+' · '+esc(j.source)+'</p><p>Skills in common · '+esc(m.hit.join(', ')||'None found')+'</p><p>Other keywords · '+esc(m.gap.join(', ')||'None found')+'</p><details><summary>Job description</summary><p>'+esc(j.desc)+'</p></details><p>Check the listing, pay and eligibility. Open the employer page and use the Chrome assistant for Auto-apply on supported forms. Extra questions require review.</p><div class="row wrap"><a class="btn main" data-a="startjob:'+id+'" href="'+esc(j.url)+'" target="_blank" rel="noopener noreferrer">Open application ↗</a>'+btn('pick:'+id,'Save job','Bookmark')+btn('extension','Auto-apply setup','CodeXml')+'</div>')
 return
 }
 if(a==='dismiss')j.status='Archived'
 if(a==='startjob'){j.status='Review';j.notes='Application opened. Awaiting employer confirmation.'}
 db.jobs.unshift(j);finish()
}
setInterval(()=>{if(key&&view===0&&!$('box').open&&autoSearchDue(lastSearchAt))findMatches()},60000)
function autoURL(j){
 if(!urlok(j.url))return false
 const u=new URL(j.url)
 return roleLocation(j,db.profile)==='matched'&&j.type==='Full-time'&&['jobs.lever.co','job-boards.greenhouse.io','jobs.ashbyhq.com'].includes(u.hostname)&&!match(j).hard.length
}
