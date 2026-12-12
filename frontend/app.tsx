import {useEffect,useState,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowRight,ArrowLeft,ArrowUpRight,Upload,Printer,FileText,X,Check,LockKeyhole,ChevronDown,ChevronLeft,ChevronRight,Copy,Mic,Square,Trash2,Scale,BookOpen,MessagesSquare,TriangleAlert,ReceiptText,RefreshCw,Send,ZoomIn,ZoomOut,PanelTop} from 'lucide-react'
import './style.css'
import {offline,runLocal,imageFor,release,respond} from './offline'
import {Samples,Engraving,cases} from './dashboard'
import {record} from './voice'

type Box=number[]
export type Ref={corroborated?:boolean,doc:number,page:number,text:string,box:Box|null,extra?:Box,value:number|null,timing:string}
export type Fee={key:string,name:string,value:number|null,status:string,timing:string,question:string,refs:Ref[]}
export type Review={case?:string,sample:boolean,live:boolean,net:number|null,total:number|null,principal:number|null,count:number|null,emi:number|null,diff:number|null,upfront:number,separate:number,fees:Fee[],scenarios:[string,number,number][],sources:Record<string,Ref[]>,gaps:string[],pages:number[],langs:string[]}
export type Reply={msg:string,refs:Ref[],calc:boolean}
const names=['Key Facts Statement','Loan agreement']
const tabs=['Loan overview','Fees & findings','Documents','Ask about my loan']
const icons=[PanelTop,ReceiptText,BookOpen,MessagesSquare]
const money=(v:number|null)=>v==null?'Unknown':(v/100).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:v%100?2:0})
const amount=(f:Fee)=>f.key==='takeover'&&f.value!=null?f.value/100+'%':money(f.value)
const unresolved=(f:Fee)=>!['Matches','Conditional'].includes(f.status)
const message=(e:unknown)=>e instanceof Error?e.message:'Please try again.'
let id=offline?'':sessionStorage.getItem('kfs')||''
async function api(path:string,body?:BodyInit,method=body?'POST':'GET'){
 const res=await fetch('/api/'+path,{method,body,headers:{'X-Review':id,'X-KFS':'1',...(typeof body==='string'?{'Content-Type':'application/json'}:{})}})
 if(!res.ok){let d=await res.json().catch(()=>({}));throw Error(typeof d.detail==='string'?d.detail:'Could not complete the request. Please retry.')}
 return path.startsWith('page/')?URL.createObjectURL(await res.blob()):res.json()
}
function Brand(){
 return <div className="brand"><svg width="33" height="37" viewBox="0 0 34 38" fill="none" aria-hidden><path d="M2 2h21l9 9v24H2z" fill="#135646"/><path d="M22 2v10h10" fill="#97c7af"/><path d="M8 20l6 6 11-12" stroke="#fff" strokeWidth="3.5"/></svg>KFS-Proof</div>
}
function Paper({second}:{second:boolean}){
 return <svg className="paper" width="122" height="106" viewBox="0 0 122 106" fill="none" aria-hidden>
 <g transform={second?'rotate(8 60 53)':'rotate(-8 60 53)'}>
 <rect x="27" y="12" width="65" height="86" rx="4" fill={second?'#dae3ed':'#c7e2d8'} stroke="currentColor" transform="rotate(-10 60 53)"/>
 <path d="M33 7h49l14 14v69q0 4-4 4H33q-4 0-4-4V11q0-4 4-4Z" fill="#fffefa" stroke="currentColor" strokeWidth="1.6"/>
 <path d="M82 7v14h14" stroke="currentColor" fill={second?'#dae3ed':'#c7e2d8'}/>
 <path d="M39 21h22" stroke="currentColor" strokeWidth="3.5"/>
 <path d="M39 30h45M39 36h34M39 43h45" stroke="currentColor" opacity=".58" strokeWidth="1.5"/>
 {second?<><path d="M39 50h44M39 56h30M39 80h40" stroke="currentColor" opacity=".52"/><path d="M38 76q23-25 16-8t9 2q-2 10 9 2l9 2" stroke="currentColor" strokeWidth="1.5"/></>:<><rect x="39" y="52" width="46" height="28" fill="#ebf6f0" stroke="currentColor"/><path d="M39 61h46m-46 9h46M67 52v28" stroke="currentColor"/></>}
 </g>
 {second?<g transform="rotate(36 90 72)"><path d="M85 45h10v48l-5 12-5-12z" fill="#fff" stroke="currentColor" strokeWidth="1.6"/><path fill="currentColor" d="M85 54h10v38H85zm0-12h10v8H85zm2 56h6l-3 7z"/></g>:<><circle cx="88" cy="78" r="17" fill="#d4ecdc" stroke="currentColor" strokeWidth="1.6"/><text x="81" y="86" fontSize="22" fill="currentColor">₹</text></>}
 </svg>
}
function Zone({idx,file,set}:{idx:number,file?:File,set:(f?:File)=>void}){
 const input=useRef<HTMLInputElement>(null)
 const [drag,hover]=useState(false)
 const [err,error]=useState('')
 function choose(f?:File){
  error('')
  if(f&&(!/\.pdf$/i.test(f.name)||f.size>8000000||!f.size)){error('Choose a non-empty PDF under 8 MB.');set();return}
  set(f)
 }
 return <div className={'zone z'+idx+(drag?' drag':'')+(file?' chosen':'')} onDragOver={e=>{e.preventDefault();hover(true)}} onDragLeave={()=>hover(false)} onDrop={e=>{e.preventDefault();hover(false);choose(e.dataTransfer.files[0])}}>
 <input hidden type="file" accept=".pdf,application/pdf" aria-label={names[idx]} ref={input} onChange={e=>{if(e.target.files?.length)choose(e.target.files[0]);e.target.value=''}}/>
 <button className="pick" onClick={()=>input.current?.click()}>
 <Paper second={!!idx}/><span><strong>{names[idx]}</strong>
 <small>{file?<><Check/>{file.name} · {Math.ceil(file.size/1024)} KB</>:err||'Drop PDF here · Up to 8 MB'}</small></span>
 <span className="browse"><Upload/>{file?'Replace':'Choose PDF'}</span></button>
 {file&&<button className="clear" aria-label={'Remove '+names[idx]} onClick={()=>choose()}><X/></button>}
 </div>
}
function App(){
 const [r,review]=useState<Review>(),[files,setFiles]=useState<(File|undefined)[]>([]),[error,fail]=useState(''),[stage,progress]=useState(id?'Opening review':'')
 const [live,setLive]=useState(false),[available,enable]=useState(false)
 useEffect(()=>{if(offline)return;api('config').then(c=>{enable(c.live)}).catch(()=>fail('Start the local server with start.command and open http://127.0.0.1:8121.'));if(id)poll()},[])
 async function poll(){
  try{for(;;){
   const state=await api('review')
   if(state.error){await api('review',undefined,'DELETE');throw Error(state.error)}
   if(state.result){review(state.result);progress('');window.scrollTo(0,0);return}
   progress(state.stage);await new Promise(res=>setTimeout(res,350))
  }}catch(e){fail(message(e));sessionStorage.removeItem('kfs');id='';progress('')}
 }
 async function begin(sample:boolean,online=live,which='sample'){
  fail('')
  if(offline){
   if(!sample&&(!files[0]||!files[1])){fail('Select both PDFs to begin.');return}
   progress('Opening the local reader')
   try{review(await runLocal(sample?which:undefined,files,progress));window.scrollTo(0,0)}
   catch(e){release();fail(message(e))}
   finally{progress('')}
   return
  }
  const data=new FormData()
  if(!sample){if(!files[0]||!files[1]){fail('Select both PDFs to begin.');return}
   data.append('kfs',files[0]);data.append('agreement',files[1])}
  progress('Reading pages')
  try{const res=await api('start?sample='+sample+'&live='+online+'&case='+which,data);id=res.id;sessionStorage.setItem('kfs',id);await poll()}
  catch(e){fail(message(e));progress('')}
 }
 async function reset(remove:boolean){
  if(remove&&!window.confirm('Delete this review and both documents?'))return
  if(!offline&&id){try{await api('review',undefined,'DELETE')}catch(e){if(!message(e).includes('expired')){fail(message(e));return}}}
  release();id='';if(!offline)sessionStorage.removeItem('kfs');review(undefined);setFiles([]);fail('');window.scrollTo(0,0)
 }
 useEffect(()=>{
  if(!r)return
  const timer=setTimeout(()=>{release();review(undefined);setFiles([]);fail('Review expired. Start a new review.');if(!offline)sessionStorage.removeItem('kfs');id=''},1800000)
  return ()=>clearTimeout(timer)
 },[r])
 const sample=<button className="sample" disabled={!!stage} onClick={()=>begin(true)}><FileText/>Try a sample loan <ArrowRight/></button>
 return <><header><div className="wrap"><Brand/>{r?<div className="actions"><button onClick={()=>reset(false)}><ArrowLeft/>Dashboard</button>{<button title="Delete review" aria-label="Delete review" onClick={()=>reset(true)}><Trash2/><span>Delete review</span></button>}</div>:sample}</div></header>
 {error&&<div role="alert" className="error"><TriangleAlert/>{error}<button onClick={()=>fail('')} aria-label="Dismiss"><X/></button></div>}
 {stage?<main className="loading" role="status"><RefreshCw/>{stage}…</main>:r?<Workspace r={r} rerun={available&&r.sample?async()=>{await reset(false);await begin(true,true,r.case)}:undefined}/>:<main className="dashboard wrap">
 <div className="mast"><div><div className="kicker">Personal loan review</div>
 <h1>Understand your loan <em>before you sign.</em></h1>
 <p>Check what you’ll receive, what you’ll repay and which charges to question.</p></div><Engraving/></div>
 <div className="dashgrid"><section className="upload">
 <div className="between"><h2>Review your loan</h2><small>{files.filter(Boolean).length} of 2 PDFs</small></div>
 <p>Upload a Key Facts Statement and the matching agreement.</p>
 <div className="pair">{names.map((name,i)=><Zone key={name} idx={i} file={files[i]} set={f=>{const next=[...files];next[i]=f;setFiles(next);fail('')}}/>)}</div>
 {available&&<label className="toggle"><input type="checkbox" checked={live} onChange={e=>setLive(e.target.checked)}/>Use Featherless for extraction and questions</label>}
 <button className="primary wide" onClick={()=>begin(false)}>Review my loan <ArrowRight/></button>
 <p className="privacy"><LockKeyhole/>{live?'Financial lines and questions go to Featherless.':offline?'PDFs stay in this tab. Refresh to clear them.':'Local review · Documents expire after 30 minutes.'}</p>
 </section><Samples open={key=>begin(true,live,key)}/></div>
 </main>}
 <footer className="wrap"><span>KFS-Proof</span><span>Fixed instalments · INR loans</span><details><summary>Privacy &amp; limitations</summary><p>{offline?'This file reads PDFs inside the browser. Refreshing clears the review. It supports common English wording on text PDFs. Check the original documents for missed fees. No information is sent to a provider.':<>Local rules cover common English loan terms. Unusual layouts and additional fees can be missed. Verify every figure before signing. Live mode sends selected lines and questions to Featherless, which may include personal information. Gnani receives audio when you record. Reviews stay in server memory for 30 minutes or until you delete or replace them. Provider policies apply to external processing. This is a document comparison, not legal advice.</>}</p></details></footer></>
}
type Jump=(ref:Ref)=>void
function Source({item,go}:{item:Ref,go:Jump}){
 return <button className="link" onClick={()=>go(item)}>{item.doc?'Agreement':'KFS'} · p. {item.page}<ArrowUpRight/></button>
}
function Evidence({refs,go}:{refs:Ref[],go:Jump}){
 return <div className="evidence">{refs.map((a,i)=><div key={i}><Source item={a} go={go}/>{a.corroborated&&<small> · Model and local reading agree</small>}<p>{a.value===null&&a.text.toLowerCase().includes('fees')?'Section checked · ':''}“{a.text}”</p></div>)}</div>
}
function CopyQuestion({fee}:{fee:Fee}){
 const [state,set]=useState('')
 async function copy(){
  try{await navigator.clipboard.writeText(fee.question);set('Copied')}catch{set('Select and copy the question above')}
 }
 return <div className="question"><p>{fee.question}</p><button className="secondary" onClick={copy}>{state==='Copied'?<Check/>:<Copy/>}{state||'Copy question for lender'}</button></div>
}
function Scenarios({r}:{r:Review}){
 return <div className="scenario"><table><thead><tr><th>How it’s charged</th><th>You receive</th><th>You pay</th></tr></thead><tbody>{r.scenarios.map(([label,a,b])=><tr key={label}><td>{label}</td><td>{money(a)}</td><td>{money(b)}</td></tr>)}</tbody></table><small>Each row is a separate possibility. Only one can apply.{r.separate>0?' Includes confirmed separate charges.':''}</small></div>
}
function PrintReport({r}:{r:Review}){
 const lender=cases.find(c=>c.key===r.case)?.name
 return <section className="printReport">
 <Brand/><h1>{lender||'Personal loan'} · {money(r.principal)}</h1>
 <p>{r.sample?'Fictional sample · ':''}Fixed monthly instalments · INR</p>
 <table><tbody>
 <tr><td>Expected deposit after confirmed deductions</td><td>{money(r.net)}</td></tr>
 <tr><td>Scheduled instalments ({r.count??'unknown'} × {money(r.emi)})</td><td>{money(r.total)}</td></tr>
 <tr><td>Scheduled instalments minus expected deposit</td><td>{money(r.diff)}</td></tr>
 {r.separate>0&&<tr><td>Other confirmed payments</td><td>{money(r.separate)}</td></tr>}
 </tbody></table>
 {r.gaps.map(g=><p key={g}>{g}</p>)}
 {r.fees.map(f=><div className="printRow" key={f.key}><h2>{f.name} · {f.value===null?f.status:amount(f)+' · '+f.status}</h2>
 {f.refs.map((v,i)=><p key={i}><b>{names[v.doc]} p. {v.page}</b> · {v.text}</p>)}
 {f.key==='service'&&r.scenarios.length>0&&<Scenarios r={r}/>}
 {f.status!=='Matches'&&<p><b>Ask the lender</b> · {f.question}</p>}</div>)}
 {r.emi==null&&<p>Please send the exact monthly instalment and full repayment schedule before I sign.</p>}
 <small>Conditional and unresolved charges are excluded from base totals. Verify the original terms before signing.</small>
 </section>
}

function Workspace({r,rerun}:{r:Review,rerun?:()=>void}){
 const [tab,change]=useState(0),[from,origin]=useState(0),[target,highlight]=useState<Ref>(),[calc,show]=useState(-1)
 const [compare,toggle]=useState(r.case==='conflict'),[focus,setFocus]=useState('')
 const issues=r.fees.filter(unresolved),fee=issues.find(f=>f.key==='service')||issues[0]
 const processing=r.fees.find(f=>f.key==='processing')
 function select(t:number){change(t);window.scrollTo(0,0)}
 const go=(a:Ref)=>{origin(tab);highlight({...a});show(-1);select(2)}
 const formula=[r.net==null?'Check principal and upfront fees':money(r.principal)+' − '+money(r.upfront)+' upfront',r.total==null?'Check payment count and amount':r.count+' × '+money(r.emi)+' monthly']
 const refs=calc===0?[...(r.sources.principal||[]),...r.fees.filter(f=>f.timing==='upfront').flatMap(f=>f.refs)]:[...new Map([...(r.sources.count||[]),...(r.sources.emi||[])].map(a=>[a.doc+a.text,a])).values()]
 return <main className="workspace wrap"><PrintReport r={r}/>
 <div className="between title"><div><h1>{cases.find(c=>c.key===r.case)?.name||'Personal loan review'}</h1><div className="meta">{r.sample&&<span>Fictional sample</span>}{offline?'Local PDF analysis · offline':r.live?'Featherless + verified rules':'Local rules · check against originals'}</div></div><div className="row"><button className="secondary" onClick={()=>window.print()}><Printer/>Print / Save PDF</button>{rerun&&<button className="link" onClick={rerun}><RefreshCw/>Rerun live</button>}</div></div>
 <nav>{tabs.map((t,i)=>{const Icon=icons[i];return <button key={t} aria-current={tab===i?'page':undefined} onClick={()=>select(i)}><Icon/>{t}</button>})}</nav>
 <section hidden={tab!==0}>
 <div className="metrics">{['Expected deposit','Scheduled instalments'].map((t,i)=><div key={i}><small>{t}</small><strong>{money(i?r.total:r.net)}</strong><p>{formula[i]}</p><button className="link" onClick={()=>show(i)}>View calculation <ArrowUpRight/></button></div>)}
 <div><small>Needs clarification</small><strong>{issues.length+r.gaps.length}</strong><p>{issues.length} unresolved fees · {r.gaps.length} checks</p><button className="link" onClick={()=>select(1)}>See findings <ArrowRight/></button></div></div>
 {r.gaps.length>0&&<div className="note">{r.gaps.join(' ')} {r.emi==null&&r.sources.count?.[0]&&<Source item={r.sources.count[0]} go={go}/>}</div>}
 {r.diff!=null&&<p className="difference">Scheduled instalments minus expected deposit = <b>{money(r.diff)}</b>. {processing&&<>Processing fee <Source go={go} item={processing.refs[0]}/></>}</p>}
 {r.separate>0&&<p>Confirmed payments outside instalments: {money(r.separate)}</p>}
 {fee?<article className="finding"><div className="between"><span className="badge"><TriangleAlert/>Needs clarification</span><Source item={fee.refs[0]} go={go}/></div>
 <h2>{fee.status==='Amounts differ'&&fee.refs.every(a=>a.value!=null)&&fee.key!=='takeover'?fee.name+' differs by '+money(Math.abs((fee.refs[0].value||0)-(fee.refs[1].value||0))):amount(fee)+' '+fee.name.toLowerCase()}</h2>
 {fee.status==='Amounts differ'&&fee.key!=='takeover'&&<div className="conflict">{fee.refs.slice(0,2).map(a=><div key={a.doc}><Source item={a} go={go}/><b>{money(a.value)}</b>{fee.timing==='upfront'&&r.principal!=null&&a.value!=null&&<p>Possible deposit {money(r.principal-a.value)}</p>}</div>)}</div>}
 <p>{fee.key==='service'&&fee.status==='Only found in agreement'?'The agreement mentions this charge. We couldn’t match it to the KFS fee section or verify when you pay it.':fee.status+'. Confirm the terms before signing.'}</p>
 <div className="row"><button className="link" onClick={()=>toggle(!compare)}><Scale/>Compare wording<ChevronDown/></button>{r.scenarios.length>0&&<button className="link" onClick={()=>{requestAnimationFrame(()=>document.querySelector('.scenario')?.scrollIntoView({block:'center',behavior:'smooth'}))}}>See possible impact<ChevronDown/></button>}</div>
 {compare&&<Evidence refs={fee.refs} go={go}/>}
 {r.scenarios.length>0&&<Scenarios r={r}/>}<CopyQuestion fee={fee}/></article>:<article><h2>{r.gaps.length?'Check the original documents':'No differences found in the fees we could compare'}</h2><p>Review the source wording to check for other charges.</p>{processing&&<Evidence refs={processing.refs} go={go}/>} {r.emi==null&&<CopyQuestion fee={{key:'emi',name:'Instalment',status:'Missing',timing:'unclear',value:null,refs:[],question:'Please send the exact monthly instalment, due dates and total amount payable in a complete repayment schedule before I sign.'}}/>}</article>}
 </section>
 <section hidden={tab!==1}>
 {r.gaps.map(g=><div className="note" key={g}>{g}</div>)}
 {['upfront','included','separate','recurring','unclear','conditional'].map(k=>{
 const items=r.fees.filter(f=>f.timing===k)
 return items.length?<div key={k}><h3>{({upfront:'Upfront deductions',included:'Included in instalments',separate:'Separate payments',recurring:'Recurring charges',unclear:'Unclear timing',conditional:'Conditional charges'} as Record<string,string>)[k]}</h3>
 {items.map(f=><article className="fee" key={f.key}><button aria-expanded={focus===f.key} className="feeline" onClick={()=>setFocus(focus===f.key?'':f.key)}><b>{f.name}</b><strong>{amount(f)}</strong><span className={unresolved(f)?'badge':'ok'}>{f.status}</span><ChevronDown/></button>
 {focus===f.key&&<><Evidence refs={f.refs} go={go}/><p>{f.key==='takeover'?'Applies to outstanding principal on switching lenders. Excluded from scheduled totals.':f.status==='Matches'&&k==='upfront'?'Deducted once before disbursal.':unresolved(f)?'Excluded from confirmed deductions until clarified.':'Check the timing against your schedule.'}</p>
 {f.key==='service'&&r.scenarios.length>0&&<Scenarios r={r}/>}<CopyQuestion fee={f}/></>}</article>)}</div>:null})}
 {!r.fees.length&&<p>No fee amounts verified. Check both PDFs.</p>}
 </section>
 <section hidden={tab!==2}><Documents r={r} target={target} active={tab===2} back={()=>select(from)}/></section>
 <section hidden={tab!==3}><Ask r={r} go={go} active={tab===3}/></section>
 {calc>=0&&<dialog ref={d=>{if(d&&!d.open)d.showModal()}} onCancel={()=>show(-1)}><div className="between"><h2>{calc?'Scheduled instalments':'Expected deposit'}</h2><button aria-label="Close" onClick={()=>show(-1)}><X/></button></div><p>{formula[calc]} = <b>{money(calc?r.total:r.net)}</b></p><Evidence refs={refs} go={go}/><p>Conditional and unresolved charges are excluded.</p></dialog>}
 </main>
}
function Documents({r,target,active,back}:{r:Review,target?:Ref,active:boolean,back:()=>void}){
 const [doc,set]=useState(0),[pages,change]=useState([1,1])
 useEffect(()=>{if(target&&active){set(target.doc);change(p=>p.map((n,i)=>i===target.doc?target.page:n))}},[target,active])
 return <><div className="between"><button className="link" onClick={back}><ArrowLeft/>Back to review</button><div className="switch">{names.map((n,i)=><button key={n} aria-pressed={i===doc} onClick={()=>set(i)}>{i?'Agreement':'KFS'}</button>)}</div></div>
 <div className="documents">{names.map((n,i)=><article className={doc===i?'visible':''} key={n}>
 <div className="between"><b>{n}</b><div className="row"><button aria-label={'Previous '+n} disabled={pages[i]<=1} onClick={()=>change(p=>p.map((v,d)=>d===i?v-1:v))}><ChevronLeft/></button>{pages[i]} / {r.pages[i]}<button aria-label={'Next '+n} disabled={pages[i]>=r.pages[i]} onClick={()=>change(p=>p.map((v,d)=>d===i?v+1:v))}><ChevronRight/></button></div></div>
 {active&&<Page doc={i} n={pages[i]} target={target?.doc===i&&target.page===pages[i]?target:undefined}/>}</article>)}</div></>
}
function Page({doc,n,target}:{doc:number,n:number,target?:Ref}){
 const [src,set]=useState(''),[err,fail]=useState(''),[zoom,toggle]=useState(false)
 useEffect(()=>{let alive=true,url='';set('');fail('')
 ;(offline?imageFor(doc,n):api('page/'+doc+'/'+n)).then(v=>{if(alive){url=v;set(v)}else URL.revokeObjectURL(v)}).catch(e=>fail(message(e)))
 return ()=>{alive=false;if(url)URL.revokeObjectURL(url)}},[doc,n])
 return <>{target&&<p className="quote">“{target.text}”</p>}<button className="link" onClick={()=>toggle(!zoom)}>{zoom?<ZoomOut/>:<ZoomIn/>}{zoom?'Fit page':'Zoom in'}</button>
 <div className="viewport">{err||(src?<div className="sheet" style={{width:zoom?'175%':'100%'}}><img src={src} onLoad={e=>{const mark=e.currentTarget.parentElement?.querySelector('mark');if(mark&&mark.getBoundingClientRect().bottom>window.innerHeight)mark.scrollIntoView({block:'center'})}} alt={names[doc]+' page '+n}/>{[target?.box,target?.extra].map((box,i)=>box&&<mark key={i} style={{left:box[0]*100+'%',top:box[1]*100+'%',width:box[2]*100+'%',height:box[3]*100+'%'}}/>)}</div>:'Opening page…')}</div></>
}
function Ask({r,go,active}:{r:Review,go:Jump,active:boolean}){
 const [q,type]=useState(''),[last,sent]=useState(''),[reply,set]=useState<Reply>(),[balance,value]=useState(''),[busy,wait]=useState(false),[err,fail]=useState(''),[lang,language]=useState(r.langs[0]),[recording,on]=useState(false)
 const stop=useRef<((cancel?:boolean)=>void)|null>(null)
 useEffect(()=>{if(!active){stop.current?.(true);on(false)}return ()=>stop.current?.(true)},[active])
 const service=r.fees.find(f=>f.key==='service')
 const suggestions=['How much will reach my account?',service?'Is the '+amount(service)+' fee included?':'Which fees apply?','What happens if I switch banks?']
 async function ask(text:string,b?:string){
  if(!text.trim())return
  wait(true);fail('');type(text)
  try{
   if(offline)set(respond(r,text,b))
   else set(await api('ask',JSON.stringify({q:text,balance:b})))
   sent(text);if(!b)value('')
  }catch(e){fail(message(e))}finally{wait(false)}
 }
 async function voice(){
  if(recording){stop.current?.();return}
  fail('')
  if(!lang){fail('Voice is unavailable until Gnani passes a live speech check. You can still type.');return}
  try{stop.current=await record(async audio=>{
    on(false);wait(true)
    try{const form=new FormData();form.append('audio',audio,'question.wav');type((await api('speech?lang='+lang,form)).transcript)}
    catch(e){fail(message(e))}finally{wait(false)}
   });on(true)
  }catch{fail('Microphone unavailable. Allow microphone access or type your question.')}
 }
 return <article className="ask"><h2>Ask about my loan</h2><p>Check a figure or find the clause behind a fee.</p>
 <div className="suggestions">{suggestions.map(s=><button key={s} disabled={busy||recording} onClick={()=>ask(s)}>{s}<ArrowUpRight/></button>)}</div>
 {!offline&&<div className="voice"><select aria-label="Speech language" disabled={recording||!lang} value={lang||''} onChange={e=>language(e.target.value)}>{lang?r.langs.map(l=><option value={l} key={l}>{l==='hi-IN'?'Hindi':'English'}</option>):<option value="">Voice unavailable</option>}</select><small>{recording?'Recording… Stop to transcribe.':'Gnani receives recorded audio. Check the transcript before sending.'}</small></div>}
 <form onSubmit={e=>{e.preventDefault();ask(q)}}>{!offline&&<button type="button" aria-label={recording?'Stop recording':'Record question'} disabled={busy} onClick={voice}>{recording?<Square/>:<Mic/>}</button>}<input value={q} maxLength={480} aria-label="Question or transcript" onChange={e=>type(e.target.value)} placeholder="Type your question…"/><button aria-label="Send question" disabled={busy||recording||!q.trim()} className="primary"><Send/></button></form>
 {err&&<p role="alert" className="note">{err}</p>}{busy&&<p role="status">Checking…</p>}
 {reply&&<div className="reply" aria-live="polite"><b>{last}</b><p>{reply.msg}</p>{reply.calc&&(<form onSubmit={e=>{e.preventDefault();ask(last,balance)}}><input placeholder="Outstanding principal (₹)" aria-label="Outstanding principal" value={balance} onChange={e=>value(e.target.value)} required inputMode="decimal"/><button disabled={busy} className="primary">Estimate</button></form>)}<Evidence refs={reply.refs} go={go}/></div>}
 </article>
}
createRoot(document.getElementById('root')!).render(<App/>)
