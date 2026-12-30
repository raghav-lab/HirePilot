// Chrome serializes this function into an isolated world. Keep helpers inside it.
function attempt(data,target,pdf,mode='apply',approved=[],flow=null){
 const review=reason=>({state:'review',reason,fields:[],issues:[reason]})
 if(location.href!==target||document.documentElement.dataset.hpSent)return review('Page changed or a submission was already attempted.')
 const aliases={
 name:['name','full name','your name','candidate name','applicant name'],
 first:['first name','given name'],last:['last name','family name','surname'],
 email:['email','email address','personal email','e mail'],
 phone:['phone','phone number','mobile number','contact number','mobile'],
 github:['github','github url','github profile'],linkedin:['linkedin','linkedin url','linkedin profile url','linkedin profile'],
 college:['college','college name','university','university name','institution'],
 year:['year of graduation','year of passing','graduation year','year of passing graduation b tech'],
 years:['years of experience','total years of experience'],
 classX:['year of passing class x','10th passing year'],classXII:['year of passing class xii','12th passing year'],
 cgpaX:['10th cgpa out of 10'],cgpaXII:['12th cgpa out of 10'],cgpa:['graduation b tech cgpa out of 10','b tech cgpa out of 10'],
 specialization:['graduation b tech specialization','specialization','branch of study'],
 city:['current location city','current city'],region:['current location state','current state'],
 homeCity:['hometown city'],homeState:['hometown state'],currentLocation:['current location'],
 company:['current company','current employer'],projects:['describe your project details if not applicable fill na','project details'],
 achievements:['describe your achievements if not applicable fill na','achievements'],
 automation:['tell us about an instance where you identified an opportunity for automation and implemented a solution in your personal or professional life']
 }
 const normalize=x=>String(x||'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
 const visible=x=>x.isConnected&&!x.disabled&&!x.readOnly&&!x.closest('[inert],[hidden],[aria-hidden=true]')&&x.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&x.getBoundingClientRect().width>=25&&x.getBoundingClientRect().height>=10
 const labelText=node=>{const copy=node?.cloneNode(true);copy?.querySelectorAll('input,select,textarea,button').forEach(el=>el.remove());return copy?.textContent}
 const label=x=>normalize(x.getAttribute('aria-label')||x.getAttribute('aria-labelledby')?.split(/\s+/).map(id=>document.getElementById(id)?.textContent).join(' ')||labelText(x.labels?.[0])||labelText(x.closest('label'))||x.placeholder||x.name||x.id)
 const keyFor=x=>Object.keys(aliases).find(k=>aliases[k].includes(label(x)))
 if(mode==='preview'){
  if(location.href!==target)return review('Page changed. Reopen the extension preview.')
  const allControls=[...document.querySelectorAll('input,select,textarea,[role="combobox"],[role="checkbox"],[role="radio"],[role="listbox"],[contenteditable="true"]')].filter(visible)
  const controls=allControls.slice(0,120)
  const buttons=[...document.querySelectorAll('button,input[type="button"],input[type="submit"]')].filter(visible).map(x=>({label:labelText(x)||x.value||x.getAttribute('aria-label')||'',type:x.type||'button'})).slice(0,30)
  const next=buttons.filter(x=>/^(next|continue|next step)$/i.test(normalize(x.label))).length
  const hasCaptcha=Boolean(document.querySelector('iframe,[class*="captcha" i],[id*="captcha" i],[data-sitekey]'))
  const declaration=Boolean(/\b(consent|agree|certify|acknowledge|terms of use|attest|authorization|sponsorship)\b/i.test(document.body?.innerText||''))
  return {state:'preview',origin:location.origin,forms:document.forms.length,controls:controls.map((x,i)=>({i,label:String(labelText(x.labels?.[0])||labelText(x.closest('label'))||x.getAttribute('aria-label')||x.getAttribute('aria-labelledby')?.split(/\s+/).map(id=>document.getElementById(id)?.textContent).join(' ')||x.placeholder||x.name||x.id||'Unlabelled control').trim(),type:x.type||x.getAttribute('role')||x.tagName.toLowerCase(),required:Boolean(x.required||x.getAttribute('aria-required')==='true'),autocomplete:x.autocomplete||'',accept:x.accept||'',multiple:Boolean(x.multiple),options:x.tagName==='SELECT'?[...x.options].filter(o=>!o.disabled).map(o=>String(o.textContent||'').trim()).filter(Boolean).slice(0,40):[]})),buttons,hasCaptcha,declaration,nextSteps:next,moreControls:allControls.length>controls.length}
 }
 const guided=mode==='apply'&&flow
 const continuation=guided&&flow.step>1
 const previous=globalThis.hpPreviousStep
 if(continuation&&!flow.cross&&(!previous||previous.id!==flow.id||previous.controls.some(visible)))return {state:'waiting',reason:'Complete the current step and continue on the employer page first.'}
 const forms=[...document.forms].filter(f=>[...f.elements].some(x=>visible(x)&&(continuation?['text','email','tel','number','url','select-one','textarea','file'].includes(x.type):keyFor(x)==='email')))
 if(continuation&&!forms.length)return {state:'waiting'}
 if(mode==='apply'&&!continuation&&!forms.length)return {state:'waiting',reason:'Waiting for the employer form to load.'}
 if(mode==='apply'&&forms.length!==1)return review('A single application form could not be identified.')
 const f=mode==='apply'?forms[0]:null
 if(f&&(new URL(f.action).origin!==location.origin||f.target&&f.target!=='_self'))return review('Check the destination before sharing information.')
 const inputs=()=>f?[...f.elements]:[...document.querySelectorAll('input,select,textarea')]
 const nav=()=>inputs().filter(x=>visible(x)&&['button','submit'].includes(x.type)&&/^(next|continue|next step)$/i.test((x.innerText||x.value||'').trim()))
 const wizard=guided&&(continuation||nav().length)
 const fields=[],issues=[],filled=[],uploads=[]
 const all=inputs()
 const [first,last,...extra]=String(data.name||'').trim().split(/\s+/)
 if(last&&!extra.length)Object.assign(data,{first,last})
 for(const [i,x] of all.entries()){
  if(!visible(x)||['button','submit','reset','hidden'].includes(x.type))continue
  const key=keyFor(x),title=label(x)||'unlabelled field'
  if(x.type==='file'){uploads.push(x);continue}
  if(!key||!['text','email','tel','number','url','select-one','textarea'].includes(x.type)||x.getAttribute('role')==='combobox'&&x.tagName!=='SELECT'){
   issues.push(title);continue
  }
  if(x.value?.trim()){issues.push(title+' already filled');continue}
  const info={i,key,label:title}
  if(!String(data[key]??'').trim()){issues.push(title+' missing');continue}
  if(mode==='scan'){fields.push(info);continue}
  if(mode==='selected'&&!approved.some(a=>a.i===i&&a.key===key&&a.label===title))continue
  let value=String(data[key])
  if(x.type==='select-one'){
   const opts=[...x.options].filter(o=>!o.disabled&&o.value&&normalize(o.textContent)===normalize(value))
   if(opts.length!==1){issues.push(title+' needs selection');continue}
   value=opts[0].value
  }
  if(!visible(x)||x.value||location.href!==target||label(x)!==title||x.maxLength>0&&value.length>x.maxLength){issues.push(title+' changed');continue}
  const proto=x.type==='select-one'?HTMLSelectElement.prototype:x.type==='textarea'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto,'value').set.call(x,value)
  for(const event of ['input','change'])x.dispatchEvent(new Event(event,{bubbles:true}))
  fields.push(info);filled.push({x,value,title})
 }
 if(mode!=='apply')return {fields,issues}
 let attachment=null
 if(uploads.length){
  const input=uploads[0]
  if(pdf&&uploads.length===1&&visible(input)&&!input.files.length&&/\b(resume|cv)\b/.test(label(input))&&location.href===target){
   const transfer=new DataTransfer()
   transfer.items.add(new File([Uint8Array.from(atob(pdf),c=>c.charCodeAt(0))],'Resume.pdf',{type:'application/pdf'}))
   attachment=transfer.files[0]
   input.files=transfer.files
   input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  if(!attachment||input.files[0]!==attachment||!visible(input)||f.enctype!=='multipart/form-data')issues.push('Verify attachment')
 }else if(pdf&&!wizard)issues.push('Resume field unavailable')
 const names=new Set(fields.map(x=>x.key))
 const identity=names.has('email')&&(names.has('name')||names.has('first')&&names.has('last'))
 if(!continuation&&!identity)issues.push('Check name and email')
 if(document.querySelector('iframe,[class*="captcha"],[id*="captcha"],[data-sitekey]')||f.querySelector('input[type=checkbox],input[type=radio],input[type=password],[role=checkbox],[role=combobox],[contenteditable=true]'))issues.push('Verification or custom controls')
 if(/consent|agree|certify|acknowledge|terms of use|attest|authorization|sponsorship|internship/i.test(f.innerText))issues.push('Review declarations')
 const buttons=inputs().filter(x=>x.type==='submit'&&visible(x))
 const next=wizard&&nav().length===1&&nav()[0].type==='button'&&buttons.length===0&&flow.step<5&&fields.length>0?nav()[0]:null
 const b=buttons[0]
 if(!next&&(buttons.length!==1||!/^submit application$/i.test((b.innerText||b.value||'').trim())||['formaction','formmethod','formtarget','formnovalidate'].some(a=>b.hasAttribute(a))))issues.push('Manual submission required')
 if(attachment&&uploads[0].files[0]!==attachment)issues.push('Attachment changed')
 if(!f.isConnected||f.target&&f.target!=='_self'||location.href!==target||new URL(f.action).origin!==location.origin||f.method!=='post'||f.noValidate||!f.checkValidity()||inputs().some(x=>!all.includes(x))||filled.some(({x,value,title})=>!visible(x)||x.form!==f||x.value!==value||label(x)!==title))issues.push('Recheck form values or destination')
 const result={fields,issues:[...new Set(issues)].slice(0,25),state:'review',reason:fields.length+' fields filled. Review the employer page.'}
 if(wizard){
  const controls=all.filter(x=>visible(x)&&!['button','submit','reset','hidden'].includes(x.type))
  const signature=JSON.stringify(controls.map(x=>[x.type,label(x)]))
  const seen=continuation&&!flow.cross?previous.seen:[]
  if(!controls.length||seen.includes(signature))return {...result,reason:'Repeated or empty step. Complete manually.'}
  globalThis.hpPreviousStep={id:flow.id,controls,seen:[...seen,signature]}
  if(next&&!flow.cross&&!issues.length&&next.form===f&&nav().length===1&&nav()[0]===next&&next.type==='button'){
   next.click()
   return {...result,state:'advanced',attached:Boolean(attachment),reason:'Moved to the next step.'}
  }
  if(nav().length&&flow.step<5)return {...result,state:'paused',reason:'Complete this step manually, go to the next step in the same tab, then resume from HirePilot.'}
  if(flow.manual||!fields.length||(!continuation&&!identity)||flow.step>=5||pdf&&!attachment)return {...result,reason:'Check all steps and submit manually on the employer page.'}
 }
 if(issues.length)return result
 document.documentElement.dataset.hpSent='1'
 b.click()
 return {...result,state:'attempted',reason:'Submission attempted. Verify the employer receipt.'}
}
