const daysAgo=n=>new Date(Date.parse(today()+'T12:00:00Z')-86400000*n).toISOString().slice(0,10)
const readable=x=>x?new Date(x+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short'}):'—'
let bucket='All'
const plane='<svg viewBox="0 0 38 38" fill="none"><path d="M1 17 36 3 15 22Z" fill="#a3ccff"/><path d="m15 22 21-19-11 32Z" fill="#fff"/><path d="m15 22 1 10 5-6Z" fill="#6696ff"/></svg>'
function mark(company){
 const index=Array.from(company).reduce((a,c)=>a+c.charCodeAt(0),0)%6
 return '<span class="badge b'+index+'">'+esc(company.slice(0,2).toUpperCase())+'</span>'
}
function shell(p,r){
 return `<aside id=side><div class=bar><div class=brand>${plane}HirePilot</div>${btn('menu','Close','X','bare mobile')}</div><nav>${pages.map((x,i)=>([0,4,6].includes(i)?'<label>'+({0:'Workspace',4:'Networking',6:'Personal'}[i])+'</label>':'')+'<button data-a="go:'+i+'" class="'+(view===i?'on':'')+'">'+icon(ico[i])+x+(i===3&&r.length?'<small>'+r.length+'</small>':'')+'</button>').join('')}</nav>
 <div class=bottom><div class=side-note>${icon(key?'ShieldCheck':'Layers')}<b>${key?'Encrypted vault':'Demo workspace'}</b><p>${key?(hosted?'Private account':'On this device'):'Fictional jobs and contacts. Changes reset on reload.'}</p>${key?btn('backup','Back up','Download','mini'):btn('vault',hasVault()?'Unlock workspace':'Create workspace','ArrowRight','mini')}</div>
 <button class="identity bare" data-a="go:6"><span class=avatar>${esc((p.name||'My profile').split(' ').slice(0,2).map(x=>x[0]).join(''))}</span><div><b>${esc(p.name||'My account')}</b><small>${local?'Local edition':'Web edition'}</small></div>${icon('ChevronRight')}</button></div></aside>
 <main><header class=bar><div class=row>${btn('menu','Menu','Menu','bare mobile')}<strong>${pages[view]}</strong>${key?'':tag('Demo','gray')}</div><div class=row><button class=quick data-a="search">${icon('Search')}<span>Search workspace</span><kbd>⌘ K</kbd></button><button class="bare bell" data-a="reminders" aria-label="Reminders">${icon('Bell')}${db.jobs.some(x=>x.follow||x.deadline)?'<i></i>':''}</button>${key?btn('lock','Lock','Lock','mini'):btn('vault',hasVault()?'Unlock':'Start private','Lock','mini')}</div></header><section id=content></section></main>`
}
function lookup(){
 modal('Search workspace','<input id=find placeholder="Company, role, location or recruiter" aria-label="Search all records"><div id=found></div>')
 $('find').oninput=()=>{let q=fold($('find').value);$('found').innerHTML=[...db.jobs,...db.contacts].filter(j=>fold([j.company,j.location,j.email,j.role,j.name].join(' ')).includes(q)).slice(0,16).map(j=>btn((j.role?'job:':'person:')+j.id,j.company+' · '+(j.role||j.email),j.role?'Building2':'Mail','item')).join('')||'No results'}
 $('find').oninput();$('find').focus()
}
function reminders(){
 const rows=db.jobs.flatMap(j=>[
  j.deadline?{id:j.id,date:j.deadline,kind:'Application deadline',company:j.company,role:j.role}:null,
  j.follow?{id:j.id,date:j.follow,kind:'Follow-up',company:j.company,role:j.role}:null
 ]).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind))
 modal('Deadlines & follow-ups','<p>Set dates while editing a job. Open a reminder to review, reschedule, or clear it.</p>'+rows.map(r=>btn('job:'+r.id,r.date+' · '+r.kind+' · '+r.company+' · '+r.role,'CalendarDays','item')).join('')+(rows.length?'':'<p>No deadlines or follow-ups scheduled.</p>'))
}
document.addEventListener('keydown',e=>{if(!key)return;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!$('box').open){e.preventDefault();lookup()}if(e.key==='Escape')$('side')?.classList.remove('show')})
function scanBoards(){
 const boards=HirePilotBoards
 modal('Search company boards','<p>Search verified public company job boards. Select a result to save it, then check requirements on the employer’s site.</p><div class=grid>'+field('where','Location contains','India')+field('title','Title contains','')+'</div><div class=tools><input id=boardSearch aria-label="Filter company boards" placeholder="Filter boards by company"><button type=button class="mini" id=boardAll>Select all</button><button type=button class="mini" id=boardNone>Clear</button></div><div class="board-picker" id=boardPicker>'+boards.map((b,i)=>'<label class=row data-board-name="'+esc(fold(b.company))+'"><input type=checkbox style="width:auto" name="board'+i+'" checked>'+esc(b.company)+(b.priority!=='global'?tag(b.priority==='india_2027'?'India · 2027':b.priority==='india_early_career'?'India · early career':'India · all roles','blue'):'')+'</label>').join('')+'</div><small>'+boards.length+' configured company boards use public ATS APIs. Availability and open-role counts change; search filters by location and title. Posted pay appears when available; verify undisclosed pay and eligibility on the employer’s site.</small><div id=progress role=status></div>','Search listings',async x=>{
 const progress=$('progress'),chosen=boards.filter((b,i)=>x['board'+i])
 if(!chosen.length)throw Error('Select at least one company.')
 progress.textContent='Checking '+chosen.length+' boards…'
 const results=[],fail=[]
 await Promise.all(chosen.map(async ({provider,slug,company})=>{
 try{const jobs=await loadBoard({provider,slug,where:x.where,title:x.title},true);results.push(...jobs.map(j=>({...j,company})))}
 catch{fail.push(company)}
 }))
 if(!progress.isConnected)return
 const found=results.filter(j=>!db.jobs.some(k=>unique(j,k))).sort((a,b)=>score(b)-score(a))
 const summary=(chosen.length-fail.length)+' boards checked. '+(fail.length?'Unavailable: '+fail.join(', ')+'. ':'')
 if(!found.length)throw Error(summary+'No new matching roles. Try a different location or title.')
 modal('Search results','<p>'+esc(summary)+'Showing '+Math.min(60,found.length)+' of '+found.length+' new matches.</p>'+found.slice(0,60).map((j,i)=>'<label class=row><input type=checkbox style="width:auto" name="'+i+'"><span>'+esc(j.role)+'<br><small>'+esc(j.company+' · '+j.location+' · '+cash(j))+'</small></span></label>').join(''),'Save selected',x=>{
 const selected=Object.keys(x).map(i=>found[i]);if(!selected.length)throw Error('Select a job first.')
 db.jobs.push(...selected);finish();go(1)
 })
 })
 const search=$('boardSearch'),picker=$('boardPicker')
 search.oninput=()=>picker.querySelectorAll('[data-board-name]').forEach(row=>row.hidden=!row.dataset.boardName.includes(fold(search.value)))
 $('boardAll').onclick=()=>picker.querySelectorAll('input[type=checkbox]').forEach(input=>input.checked=true)
 $('boardNone').onclick=()=>picker.querySelectorAll('input[type=checkbox]').forEach(input=>input.checked=false)
}
