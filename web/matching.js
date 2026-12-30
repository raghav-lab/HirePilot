'use strict'
const employer=x=>fold(x).normalize('NFKC').replace(/[.,]/g,'').replace(/\s+/g,' ').replace(/ (?:pvt ltd|private limited|ltd|inc|limited)$/,'').trim()
const validMail=x=>typeof x==='string'&&x.length<=254&&/^[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(x)&&!x.includes('..')
const txt=x=>String(x??'').trim().slice(0,210)
function collectLists(sheets,old=[]){
 const entries=new Map(old.map(c=>[fold(c.email),{...c}]))
 let skipped=0,duplicates=0,read=0
 for(const [sheet,rows] of sheets){
 const cols=rows[0]?.map(h=>fold(h).replace(/[^a-z0-9]/g,''))||[]
 const col=(...names)=>cols.findIndex(x=>names.includes(x))
 const a=col('companyname','company','employer','organization'),b=col('email','emailid','hremail','hremailid','emailaddress','recruiteremail')
 if(a<0||b<0)continue
 const n=col('hrname','recruitername','name','contactname'),s=col('source'),t=col('contacttype'),ok=col('acceptsapplicantresumes')
 for(const r of rows.slice(1)){
 if(!r.some(x=>txt(x)))continue
 read++
 const email=fold(r[b]),company=txt(r[a]),name=txt(r[n])
 if(!validMail(email)||!employer(company)||['na','n/a','unknown','-'].includes(employer(company))){skipped++;continue}
 const restricted=fold(r[t])==='placement_office'||['false','no','0'].includes(fold(r[ok]))||/placement (?:cell|office)|training and placement|@.*\.ac\.in$|@.*\.edu$|^no-?reply@/i.test(company+' '+name+' '+email)||/^no-?reply@/.test(email)
 const prev=entries.get(email)
 if(prev){
 duplicates++
 if(employer(prev.company)!==employer(company))prev.conflict=true
 if(restricted)prev.restricted=true
 if(!prev.name)prev.name=name
 }else entries.set(email,{id:jid(),company,email,name,source:txt(r[s])||txt(sheet),state:'New',restricted})
 }
 }
 return {contacts:[...entries.values()],skipped,duplicates,read}
}
function jobGate(j,p){
 if(!['Saved','Applied'].includes(j.status)||!urlok(j.url)||!j.location||/unspecified/i.test(j.location))return 'Needs an active saved or applied job with its official URL and location'
 if(!p.name||!validMail(p.email)||!parts(p.roles).length||!parts(p.locations).length||!parts(p.skills).length)return 'Complete your profile, target roles, skills and locations'
 if(roleLocation(j,p)!=='matched')return 'Verify that the posting accepts your preferred location'
 if(!j.desc?.trim())return 'Add the employer job description'
 if(/\b(?:closed|expired|no longer accepting applications|applications closed)\b/i.test(j.role)||/no longer accepting applications|this (?:position|role) has been filled/i.test(j.desc))return 'Listing may be closed'
 const title=fold(j.role).replace(/[^a-z0-9+#]+/g,' ').trim()
 const banned=/\b(business development|sales|recruiter|recruitment|marketing|account executive|talent acquisition|hr|customer success|finance manager|non technical)\b/
 const target=parts(p.roles).some(role=>{
 const normalized=role.replace(/[^a-z0-9+#]+/g,' ').trim()
 if(!normalized||banned.test(title)&&!banned.test(normalized))return false
 if(normalized==='software engineer'&&/\b(sde|swe|software development engineer|software developer)\b/.test(title))return true
 if(normalized==='developer'&&!/\b(software|java|web|python|stack|front end|back end|frontend|backend|mobile|android|ios|application|node|react|c\+\+) /.test(title+' '))return false
 return (' '+title+' ').includes(' '+normalized+' ')
 })
 if(!target)return 'Outside your target roles'
 const m=evaluate(j,p)
 const checks=m.check.filter(x=>!(j.type==='Full-time'&&x==='Salary not disclosed; verify before applying'))
 if(m.hard.length||checks.length)return [...m.hard,...checks].join(' · ')
 if(j.type==='Internship'&&(!Number.isFinite(+j.pay)||!j.proof?.trim()||+j.pay<=Math.max(30000,+p.stipend||0)))return 'Verify stipend'
 if(!['Full-time','Internship'].includes(j.type)||!recommended({...j,type:'Full-time',role:j.role.replace(/\bintern(ship)?\b/ig,'').trim(),pay:j.type==='Internship'?0:j.pay},p))return 'Check role, experience, location or pay'
 if(!m.hit.length)return 'No matching verified skills in description'
 return ''
}
function contactGate(c,d){
 if(c.conflict)return 'Conflicting employers'
 if(c.restricted||!validMail(c.email)||/^(noreply|no-reply|privacy|support|info|abuse|sales|admin|help|postmaster|placement|tpo)@|@(?:gmail|yahoo|outlook|hotmail|icloud|protonmail)\.com$|\.ac\.in$|\.edu$/i.test(c.email))return 'Restricted address'
 const company=employer(c.company).replace(/[^a-z0-9]/g,'')
 const domain=fold(c.email).split('@')[1].replace(/\.(co\.in|co\.uk|com\.au|com\.sg|[a-z]{2,})$/,'').split('.').at(-1).replace(/-/g,'')
 if(!domain||!company||domain!==company)return 'Company domain differs'
 if(fold(c.email)===fold(d.profile.email))return 'Own email'
 if(!['New','Draft'].includes(c.state)||d.blocked?.includes(fold(c.email)))return c.state==='New'?'Suppressed':c.state
 return ''
}
function guard(c,j,d){
 if(!c||!j||!employer(c.company)||employer(c.company)!==employer(j.company))return 'Employer mismatch'
 if((d.outbox||[]).some(x=>x.job===j.url||x.email===c.email||x.company===employer(j.company)&&Date.now()-x.time<30*86400000))return 'Already contacted or awaiting confirmation'
 if(d.contacts.some(o=>o!==c&&employer(o.company)===employer(c.company)&&['Sent','Replied','Pending'].includes(o.state)&&(!o.date||Date.now()-Date.parse(o.date)<30*86400000)))return 'Company already contacted'
 return contactGate(c,d)||jobGate(j,d.profile)
}
