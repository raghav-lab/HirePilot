import {useState} from 'react'
import {createRoot, type Root} from 'react-dom/client'
import {ArrowUpRight, Bookmark, CheckCheck, ChevronRight, CircleAlert, Compass, Inbox, MapPin, Plus, RefreshCw, Search, Send, Settings2, Users, X} from 'lucide-react'
import './overview.css'

type Row = {id:string;title:string;company:string;location:string;fit:number|null;pay:string;skills:string[];auto:boolean;status:string;reason:string;date:string;follow:string}
type Snapshot = {name:string;today:string;checking:boolean;checked:number;total:number;missing:string[];seenAt:string;live:Row[];saved:Row[];reviews:Row[];applied:Row[];contacts:number;emails:number}
const tabs = {live:'For you',saved:'Saved',reviews:'Needs review',applied:'Applied'}
type Tab = keyof typeof tabs
const dateLabel=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'})
function Job({job:j,tab}:{job:Row;tab:Tab}){
 const live=tab==='live',review=tab==='reviews'
 return <article className="opportunity">
  <span className={'companyLogo hue'+(j.company.charCodeAt(0)%5)}>{j.company.slice(0,2).toUpperCase()}</span>
  <div className="jobDetail">
   <button className="plain title" data-a={live?'inspect:'+j.id:'job:'+j.id}>{j.title}</button>
   <div className="line"><strong>{j.company}</strong><span><MapPin/>{j.location||'Location unknown'}</span></div>
   <div className="line"><span>{j.pay==='Undisclosed'?'Pay undisclosed':j.pay}</span>
   {tab==='applied'?<em>{j.status==='confirmed'?'Applied':j.status} · {dateLabel(j.date)}</em>:review?<em className="warn">{j.status==='attempted'?'Awaiting receipt':'Review required'}</em>:<span className={j.fit===null?'':'evidence'}>{j.fit===null?'Insufficient evidence':j.fit+' / 100 match'}</span>}</div>
   {review&&<p>{j.reason||'Check the requirements before continuing.'}</p>}
   {j.skills.length>0&&<div className="keywords">{j.skills.slice(0,4).map(skill=><small key={skill}>{skill}</small>)}</div>}
  </div>
  <div className="jobActions">{live&&<div>
   <button className="plain" title="Save job" aria-label={'Save '+j.title} data-a={'pick:'+j.id}><Bookmark/></button>
   <button className="plain" title="Hide job" aria-label={'Hide '+j.title} data-a={'dismiss:'+j.id}><X/></button></div>}
   <button className="action" data-a={live?'launch:'+j.id:'job:'+j.id}>{live?(j.auto?'Auto-apply':'View role'):review?'Review':'Details'}<ChevronRight/></button>
  </div>
 </article>
}
function Weekly({d}:{d:Snapshot}){
 const [period,change]=useState(7)
 const days=Array.from({length:period},(_,i)=>new Date(Date.parse(d.today)-(period-i-1)*86400000).toISOString().slice(0,10))
 const counts=days.map(day=>d.applied.filter(x=>x.date===day).length)
 const max=Math.max(...counts,1)
 return <section className="surface week"><div className="line between"><h3>Applications</h3><select aria-label="Activity range" value={period} onChange={e=>change(Number(e.target.value))}><option value="7">7 days</option><option value="14">14 days</option></select></div>
 <b>{counts.reduce((a,b)=>a+b,0)}</b> <small>recorded</small>
 <div className="columns">{days.map((day,i)=><button key={day} className="plain" data-a={'day:'+day} title={dateLabel(day)+' · '+counts[i]} aria-label={dateLabel(day)+' · '+counts[i]+' applications'}><i style={{height:100*counts[i]/max+'%'}}/></button>)}</div>
 <div className="line between"><small>{dateLabel(days[0])}</small><small>Today</small></div></section>
}
function Overview({d}:{d:Snapshot}){
 const [tab,select]=useState<Tab>('live'),[q,search]=useState(''),[limit,extend]=useState(8)
 const choose=(t:Tab)=>{select(t);search('');extend(8)}
 const rows=d[tab].filter(j=>[j.company,j.title,j.location,...j.skills].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 const reached=d.checked-d.missing.length
 const interviews=d.applied.filter(j=>j.status==='Interview').length
 const follow=d.applied.concat(d.saved,d.reviews).filter(j=>j.follow&&j.follow<=d.today)
 const uncertain=d.reviews.filter(j=>['unknown','attempted'].includes(j.status)).length
 const metric=[{tab:'live',label:'New matches',icon:Compass},{tab:'saved',label:'Saved jobs',icon:Bookmark},{tab:'reviews',label:'Needs review',icon:CircleAlert},{tab:'applied',label:'Applied',icon:CheckCheck}] as const
 return <div className="pilot">
  <div className="skyline">
   <div className="overline">JOB SEARCH &nbsp; / &nbsp; {dateLabel(d.today).toUpperCase()}</div>
   <h1>{d.name?'Welcome back, '+d.name.trim().split(/\s+/)[0]:'Your job search'}</h1>
   <p>{uncertain?uncertain+' submission outcomes need verification.':d.checking?'Checking current openings on employer boards.':d.live.length?d.live.length+' new roles match your search preferences.':'Explore opportunities and track each application.'}</p>
   <div className="line"><button className="main" data-a="discover" disabled={d.checking}><RefreshCw className={d.checking?'spin':''}/>{d.checking?'Searching…':'Refresh jobs'}</button><button data-a="go:8"><Settings2/>Automation</button><button data-a="job"><Plus/>Add job</button></div>
  </div>
  <div className="metrics">{metric.map(({tab:t,label,icon:Icon})=><button key={t} onClick={()=>choose(t)} aria-pressed={tab===t}><Icon/><div><span>{label}</span><b>{d[t].length}</b></div><ArrowUpRight/></button>)}</div>
  <div className="workspace">
   <div className="surface workspaceList">
    <div className="line between"><h2>Job pipeline</h2><button className="plain" data-a="go:6"><Settings2/>Preferences</button></div>
    <div className="listTabs">{(Object.keys(tabs) as Tab[]).map(t=><button key={t} className="plain" aria-pressed={tab===t} onClick={()=>choose(t)}>{tabs[t]}</button>)}</div>
    <label className="filterJobs"><Search/><input type="search" aria-label="Filter pipeline" value={q} placeholder="Search by role, company, skill or city" onChange={e=>search(e.target.value)}/></label>
    {rows.slice(0,limit).map(j=><Job key={j.id} job={j} tab={tab}/>)}
    {rows.length>limit&&<button onClick={()=>extend(limit+8)}>Show more</button>}
    {!rows.length&&<div className="vacant"><Inbox/><h3>{q?'No results':tab==='live'?d.checking?'Checking job boards…':!reached?'No boards reached':'No new matches':tab==='reviews'?'Nothing needs review':tab==='applied'?'No confirmed applications':'No saved jobs'}</h3>
    <p>{q?'Try a different keyword.':tab==='live'?'Check company boards or adjust your target roles and cities.':tab==='applied'?'Confirm a submission with a date and employer receipt.':'You can return to your matches at any time.'}</p>
    {tab==='live'?<button data-a="scan">Search company boards</button>:<button onClick={()=>choose('live')}>See matches</button>}</div>}
   </div>
   <div className="rail">
    <section className="surface"><h3>Search coverage</h3><p aria-live="polite">{d.checking?d.checked+' of '+d.total+' checked':reached+' of '+d.total+' boards reached'} {d.seenAt&&!d.checking?'· '+d.seenAt:''}</p>
    <div className="coverage">{Array.from({length:d.total},(_,i)=><i key={i} className={i<reached?'up':i<d.checked?'down':''}/>)}</div>
    {d.missing.length>0&&<details><summary>{d.missing.length} unavailable</summary><p>{d.missing.join(', ')}</p></details>}</section>
    <section className="surface actions"><h3>Next steps</h3>
     <button onClick={()=>choose('reviews')}><CircleAlert/>Check outcomes<b>{uncertain}</b></button>
     <button data-a="reminders"><Send/>Follow-ups due<b>{follow.length}</b></button>
     <button data-a="go:9"><Users/>Interviews<b>{interviews}</b></button>
    </section>
    <Weekly d={d}/>
    <section className="surface"><h3>Recruiter outreach</h3><p>{d.contacts} contacts · {d.emails} marked sent</p><button data-a={d.contacts?'go:5':'contacts'}>{d.contacts?'See role matches':'Import contacts'}<ChevronRight/></button></section>
   </div>
  </div>
 </div>
}
let root:Root|undefined
const ui={render(el:HTMLElement,d:Snapshot){root??=createRoot(el);root.render(<Overview d={d}/>)},dispose(){root?.unmount();root=undefined}}
Object.assign(window,{HireOverview:ui})
