import type {Review,Ref,Fee,Reply} from './app'

type Bundle={pdf:string,worker:string,cases:Record<string,string[]>}
export const offline=(globalThis as any).KFS_FILES as Bundle|undefined
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const documents:any[]=[]
let engine:Promise<any>|undefined
async function load(){
 if(!offline)throw Error('The offline reader is unavailable.')
 async function moduleFrom(data:string){
  const url=URL.createObjectURL(new Blob([bytes(data)],{type:'text/javascript'}))
  try{return await import(url)}finally{URL.revokeObjectURL(url)}
 }
 await moduleFrom(offline.worker)
 return moduleFrom(offline.pdf)
}
export function release(){
 for(const d of documents.splice(0)) void d.destroy()
}
export async function imageFor(doc:number,n:number){
 const page=await documents[doc].getPage(n)
 const base=page.getViewport({scale:1})
 const viewport=page.getViewport({scale:Math.min(1500/base.width,2100/base.height)})
 const canvas=document.createElement('canvas')
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
 await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise
 const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve))
 if(!blob)throw Error('Cannot display this page.')
 return URL.createObjectURL(blob)
}
type Row={doc:number,page:number,text:string,box:number[]|null}
async function read(pdf:any,doc:number){
 const rows:Row[]=[]
 if(!pdf.numPages||pdf.numPages>20)throw Error('Choose a PDF with 1 to 20 pages.')
 for(let page=1;page<=pdf.numPages;page++){
  const p=await pdf.getPage(page)
  const view=p.getViewport({scale:1})
  if(Math.min(view.width,view.height)<50||Math.max(view.width,view.height)>5000)throw Error('Export a standard page size.')
  const {items}=await p.getTextContent()
  const lines:Row[]=[]
  let baseline=-Infinity
  for(const it of items){
   const text=it.str?.trim()
   if(!text)continue
   const [x,y]=view.convertToViewportPoint(it.transform[4],it.transform[5])
   const left=x/view.width,top=(y-it.height)/view.height,w=it.width/view.width,h=it.height*1.15/view.height
   const prev=lines.at(-1)
   if(prev&&Math.abs(y-baseline)<2){
    prev.text+=' '+text
    if(prev.box){
     const [a,b,c,d]=prev.box
     prev.box=[Math.min(a,left),Math.min(top,b),Math.max(a+c,left+w)-Math.min(a,left),Math.max(b+d,top+h)-Math.min(top,b)]
    }
   }else lines.push({doc,page,text,box:view.rotation?null:[left,top,w,h]})
   baseline=y
  }
  const chars=lines.reduce((sum,l)=>sum+l.text.length,0)
  if(chars<12||chars>18000)throw Error((doc?'Agreement':'KFS')+' page '+page+' needs a readable text layer. Run OCR or replace this page.')
  rows.push(...lines)
 }
 return rows
}
export async function runLocal(caseId:string|undefined,files:(File|undefined)[],progress:(s:string)=>void){
 release()
 const lib=await (engine??=load())
 const all:Row[][]=[]
 for(let i=0;i<2;i++){
  progress(i?'Reading the agreement':'Reading the KFS')
  const data=caseId?bytes(offline!.cases[caseId][i]):new Uint8Array(await files[i]!.arrayBuffer())
  let pdf
  try{pdf=await lib.getDocument({data,isEvalSupported:false,useWorkerFetch:false,useWasm:false,disableFontFace:false}).promise}
  catch{throw Error('Unable to read the '+(i?'agreement':'KFS')+'. Replace damaged or password-protected PDFs.')}
  documents.push(pdf)
  all.push(await read(pdf,i))
 }
 progress('Comparing fees')
 return compare(all,documents.map(p=>p.numPages),caseId)
}
const paise=(s:string)=>{
 const n=s.replaceAll(',','').trim()
 if(!/^\d{1,11}(\.\d{1,2})?$/.test(n))throw Error('Enter a valid non-negative amount.')
 const [whole,fraction='']=n.split('.')
 return Number(whole)*100+Number(fraction.padEnd(2,'0'))
}
const fmt=(v:number|null)=>v==null?'unknown':'₹'+(v/100).toLocaleString('en-IN',{maximumFractionDigits:2})
const labels:Record<string,string>={processing:'Processing fee',service:'Service charge',takeover:'Takeover charge',other:'Additional charge'}
export function compare(docs:Row[][],pages:number[],caseId?:string):Review{
 const texts=docs.map(d=>d.map(r=>r.text).join(' '))
 if(texts[0]===texts[1])throw Error('Select two different documents.')
 if(/loan agreement/i.test(texts[0])&&/key facts statement/i.test(texts[1]))throw Error('Swap the KFS and the agreement.')
 const ids=texts.map(s=>s.match(/Reference FP-(\d+)/i)?.[1])
 if(ids[0]&&ids[1]&&ids[0]!==ids[1])throw Error('These references differ. Select PDFs for the same loan.')
 const sources:Record<string,Ref[]>={},gaps:string[]=[],fees:Fee[]=[]
 const unsupported=/floating rate|variable (rate|install?ment)|\b(USD|EUR)\b|\$|step.up/i.test(texts.join(' '))
 if(unsupported)gaps.push('Only fixed monthly INR loans are supported.')
 for(const rows of docs)rows.forEach((row,i)=>{
  const s=row.text.toLowerCase()
  const nums=[...s.matchAll(/(?:₹|inr\b|rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/g)]
  const v=nums.length===1?paise(nums[0][1]):null
  function add(key:string,value:number|null,timing='unclear',line:Row=row){
   const entries=sources[key]??=[]
   const prev=entries.find(a=>a.doc===line.doc)
   if(prev){
    if(prev.value!==value||prev.timing!==timing){prev.value=null;gaps.push('Multiple readings for '+(labels[key]||key)+'.')}
   }else entries.push({...line,value,timing})
  }
  if(/fees (and|&) (charges|deductions)|fee schedule|charges and fees/.test(s))add('section',null)
  if(/sanctioned (principal|amount|loan)|loan amount|principal amount/.test(s))add('principal',v)
  const count=s.match(/(\d{1,3})\s*(?:monthly )?(?:install?ments|emis)\b|(?:number of (?:install?ments|emis)|tenure)\s*:?\s*(\d{1,3})/)
  if(count&&/month|emi/.test(s))add('count',Number(count[1]||count[2])||null)
  if(/\b(emi|monthly install?ments?)\b/.test(s)&&nums.length&&!/fee|charge/.test(s))add('emi',v)
  if(!/\b(fees?|charges?|premium)\b/.test(s)||(!nums.length&&!s.includes('%')))return
  if(/take.?over|switching lender/.test(s)){
   const rate=s.match(/(\d+(?:\.\d{1,2})?)\s*%\s*(?:of|on)\s*(?:the )?outstanding principal/)
   const next=rows[i+1]
   const more=next?.page===row.page&&/^if /i.test(next.text)
   const ref=more?{...row,text:row.text+' '+next.text,extra:next.box}:row
   add('takeover',rate&&!nums.length?paise(rate[1]):null,'conditional',ref)
   return
  }
  const key=/processing/.test(s)?'processing':/service/.test(s)?'service':'other'
  const timing=/\b(if|upon|when|late|overdue|default)\b/.test(s)?'conditional':
   /\b(not|may|whether|or)\b/.test(s)||key==='other'?'unclear':
   /deducted|withheld|netted/.test(s)&&/up.?front|disburs|from the loan/.test(s)?'upfront':
   /included in|part of/.test(s)&&/emi|instal/.test(s)?'included':
   /per month|monthly|recurring/.test(s)?'recurring':/separately|in addition to/.test(s)?'separate':'unclear'
  add(key,s.includes('%')?null:v,timing)
 })
 function common(k:string,name:string){
  const vals=new Set((sources[k]||[]).map(a=>a.value))
  if(vals.size===1&&!vals.has(null))return sources[k][0].value
  gaps.push(name+(vals.size>1?' differs across documents.':' could not be confirmed.'))
  return null
 }
 const principal=common('principal','Principal'),count=common('count','Monthly payment count'),emi=common('emi','Monthly payment amount')
 const section=sources.section?.find(a=>!a.doc)
 const covered=section&&['processing','service','other'].some(k=>sources[k]?.some(a=>!a.doc))
 if(!covered)gaps.push('KFS fee section could not be verified.')
 let upfront=0,separate=0,blocked=false
 for(const [key,name] of Object.entries(labels)){
  const refs=sources[key]
  if(!refs)continue
  const [a,b]=refs
  let {value,timing}=a
  let status='Matches'
  if(b&&value!==b.value){status='Amounts differ';value=null}
  else if(value===null)status='Could not verify'
  else if(b&&timing!==b.timing){status='Timing differs';timing='unclear';blocked=true}
  else if(!b&&a.doc&&!covered)status='Could not verify'
  else if(key==='takeover')status='Conditional'
  else if(!b)status='Only found in '+(a.doc?'agreement':'KFS')
  else if(timing==='unclear')status='Timing unclear'
  if(timing==='upfront'&&value===null)blocked=true
  if(status==='Matches'&&value!==null){
   if(timing==='upfront')upfront+=value
   if(timing==='separate')separate+=value
  }
  if(timing==='recurring')gaps.push('Confirm whether recurring charges are included in instalments.')
  const question=key==='takeover'?'Which outstanding balance and date will you use if I switch lenders?':status==='Amounts differ'?
   'The KFS lists '+fmt(a.value)+' for the '+name.toLowerCase()+', but the agreement lists '+fmt(b.value)+'. Which amount will you deduct? Please confirm my net deposit in writing.':
   'Is the '+name.toLowerCase()+(value!==null?' of '+fmt(value):'')+' included in my instalments, deducted before disbursal, or payable separately? Please confirm in writing.'
  fees.push({key,name,value,timing,status,question,refs:a.doc&&covered?[a,section]:refs})
 }
 const net=unsupported||blocked||!covered||principal===null||upfront>principal?null:principal-upfront
 const total=unsupported||count===null||emi===null||!Number.isSafeInteger(count*emi)?null:count*emi
 const diff=total===null||net===null?null:total-net
 const scenarios:Review['scenarios']=[]
 const service=fees.find(f=>f.key==='service'&&f.timing==='unclear')?.value
 if(service!=null&&net!=null&&total!=null&&service<=net)scenarios.push(['Included in instalments',net,total+separate],['Deducted upfront',net-service,total+separate],['Paid separately',net,total+separate+service])
 return {sample:!!caseId,case:caseId,live:false,net,total,diff,principal,count,emi,fees,sources,scenarios,pages,gaps,upfront,separate,langs:[]}
}
export function respond(r:Review,q:string,b?:string):Reply{
 const src=r.sources
 if(b||/transfer|takeover|switch|change bank/i.test(q)){
  const fee=r.fees.find(f=>f.key==='takeover')
  if(fee?.value==null)return {msg:'No verified takeover rate on outstanding principal was found.',refs:[],calc:false}
  const rate=fee.value
  let msg='The clause applies '+rate/100+'% to outstanding principal on switching lenders. This is outside scheduled instalments.'
  if(b){
   const amount=paise(b)
   const cost=Number((BigInt(amount)*BigInt(rate)+5000n)/10000n)
   msg+=' Illustration using your balance: '+fmt(amount)+' × '+rate/100+'% = '+fmt(cost)+'.'
  }else msg+=' Enter your outstanding principal for an illustration.'
  return {msg,refs:fee.refs.slice(0,1),calc:true}
 }
 if(/receive|account|reach|disburs/i.test(q))return {msg:r.net==null?'The principal or upfront fees could not be verified.':'Expected deposit after confirmed deductions: '+fmt(r.net)+'.',refs:[...(src.principal||[]).slice(0,1),...(src.processing||[])],calc:false}
 if(/repay|instal|emi|how much.*pay/i.test(q))return {msg:'Scheduled instalments total '+fmt(r.total)+'.',refs:src.emi||src.count||[],calc:false}
 if(/charge|fee|service|included/i.test(q)){
  const fees=r.fees.filter(f=>!/service|included/i.test(q)||f.key==='service')
  return {msg:fees.map(f=>f.name+' ('+(f.key==='takeover'&&f.value!=null?f.value/100+'% of outstanding principal':fmt(f.value))+'): '+f.status+'. '+(f.timing==='unclear'?'Inclusion is unclear. '+f.question:f.timing+'.')).join(' ')||'No verified matching charges.',refs:fees.flatMap(f=>f.refs.slice(0,1)),calc:false}
 }
 return {msg:'Try asking about your deposit, repayment, fees or switching lenders.',refs:[],calc:false}
}
