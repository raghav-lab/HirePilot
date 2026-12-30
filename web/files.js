// Read bounded OOXML ZIP entries in the browser. Never load external relationships.
async function officeFile(buffer,sheet=false){
 const v=new DataView(buffer),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true)
 let i=buffer.byteLength-22
 while(i>=0&&u32(i)!==0x06054b50)i--
 if(i<0||u16(i+10)>1500)throw Error('Unsupported Office archive.')
 const entries=new Map(),decoder=new TextDecoder()
 let pos=u32(i+16),total=0
 for(let n=0;n<u16(i+10);n++){
  if(u32(pos)!==0x02014b50)throw Error('Invalid document directory.')
  const name=decoder.decode(new Uint8Array(buffer,pos+46,u16(pos+28)))
  entries.set(name,{start:u32(pos+42),method:u16(pos+10),size:u32(pos+20)})
  pos+=46+u16(pos+28)+u16(pos+30)+u16(pos+32)
 }
 async function read(name){
  const e=entries.get(name)
  if(!e||![0,8].includes(e.method))throw Error('Cannot open this Office file. Export it as text or CSV.')
  const i=e.start+30+u16(e.start+26)+u16(e.start+28)
  let stream=new Blob([buffer.slice(i,i+e.size)]).stream()
  if(e.method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))
  const reader=stream.getReader(),chunks=[]
  for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>16000000){await reader.cancel();throw Error('Decompressed document exceeds 16 MB.')}chunks.push(value)}
  const s=await new Blob(chunks).text()
  if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('Unsupported XML declarations.')
  const d=new DOMParser().parseFromString(s,'application/xml')
  if(d.querySelector('parsererror'))throw Error('Malformed Office document.')
  return d
 }
 const all=(node,tag)=>Array.from(node.getElementsByTagNameNS('*',tag))
 const textIn=node=>all(node,'t').map(x=>x.textContent).join('')
 if(!sheet){
  let body=all(await read('word/document.xml'),'p').map(textIn).join('\n').slice(0,160000)
  if(entries.has('word/_rels/document.xml.rels')){
   const rels=await read('word/_rels/document.xml.rels')
   for(const item of all(rels,'Relationship'))body+=profileURL(item.getAttribute('Target'))
  }
  return body
 }
 const strings=entries.has('xl/sharedStrings.xml')?all(await read('xl/sharedStrings.xml'),'si').map(textIn):[]
 const parseSheet=async name=>{
 const doc=await read(name)
 return all(doc,'row').map(row=>{
  const cells=[]
  for(const c of all(row,'c')){
   const col=c.getAttribute('r')?.match(/^[A-Z]+/)?.[0]||''
   const index=col?[...col].reduce((a,x)=>a*26+x.charCodeAt(0)-64,0)-1:cells.length
   if(index>=80)continue
   const value=all(c,'v')[0]?.textContent||'',t=c.getAttribute('t')
   cells[index]=t==='s'?strings[Number(value)]||'':t==='inlineStr'?textIn(c):value
  }
  return cells
 }).filter(r=>r.length)
 }
 if(sheet==='contacts'){
 const out=[]
 for(const name of entries.keys())if(/^xl\/worksheets\/sheet\d+\.xml$/.test(name))out.push(await parseSheet(name))
 return out
 }
 return parseSheet('xl/worksheets/sheet1.xml')
}
async function readResume(f){
 if(/\.txt$/i.test(f.name))return f.text()
 const buf=await f.arrayBuffer()
 if(/\.docx$/i.test(f.name))return officeFile(buf)
 if(!/\.pdf$/i.test(f.name))throw Error('Select a PDF, DOCX or TXT file.')
 const pdf=await import('./pdf.min.mjs')
 pdf.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',location.href).href
 const loading=pdf.getDocument({data:new Uint8Array(buf),isEvalSupported:false,useWorkerFetch:false,disableFontFace:true})
 try{
  const doc=await loading.promise
  if(doc.numPages>15)throw Error('Select a resume with 15 pages or fewer.')
  let s=''
  for(let n=1;n<=doc.numPages;n++){
   const page=await doc.getPage(n)
   const text=await page.getTextContent()
   for(const item of text.items)if(item.str!=null)s+=item.str+(item.hasEOL?'\n':' ')
   s+='\n'
   try{
    for(const {url} of await page.getAnnotations())s+=profileURL(url)
   }catch{}
  }
  return s
 }finally{await loading.destroy()}
}

function profileURL(url){return /^https?:\/\/(?:www\.)?(?:linkedin\.com\/in\/[\w%-]+|github\.com\/[a-z0-9-]+)\/?(?:[?#].*)?$/i.test(url||'')?'\nHP profile URL '+url.split(/[?#]/)[0]+'\n':''}
