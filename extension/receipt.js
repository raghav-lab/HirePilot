// Return only a short reference from an explicit receipt on the same job path.
function receipt(target) {
 const previous=new URL(target)
 const path=previous.pathname.replace(/\/apply\/?$/,'').replace(/\/$/,'')
 if(previous.origin!==location.origin||!path||![path,path+'/apply',path+'/thanks',path+'/thank-you',path+'/confirmation',path+'/success'].includes(location.pathname.replace(/\/$/,'')))return null
 if(document.querySelector('input[type=email],input[name=email],form [type=submit]'))return null
 const nodes=document.querySelectorAll('main,[role="main"],[role="status"],.application-confirmation')
 for(const el of nodes){
  if(!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue
  const text=el.innerText||''
  if(!/(?:your application (?:has been |was )?(?:received|submitted)|we (?:have )?received your application|application submitted successfully)/i.test(text))continue
  const ref=text.match(/\bapplication (?:id|reference|number)\s*[:#]\s*([a-z\d-]{5,64})\b/i)
  if(ref&&/\d/.test(ref[1]))return ref[1]
 }
 return null
}
