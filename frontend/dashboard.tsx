import {ArrowUpRight,Download} from 'lucide-react'
import {offline} from './offline'
export const cases=[
 {key:'sample',name:'Nila Credit',loan:'₹1,00,000',term:12,issue:'Unclear service charge'},
 {key:'conflict',name:'Copperleaf Finance',loan:'₹2,50,000',term:24,issue:'Conflicting processing fees'},
 {key:'clean',name:'Coastline Credit',loan:'₹75,000',term:10,issue:'Matching terms'},
 {key:'missing',name:'Vale Finance',loan:'₹1,50,000',term:18,issue:'Missing instalment amount'}
]
function Seal({i}:{i:number}){
 return <span className={'seal s'+i}><svg width="30" height="30" viewBox="0 0 32 32" fill="currentColor" aria-hidden>{[
 <path d="M3 26V6h6l14 13V6h6v20h-6L9 13v13z"/>,
 <path d="M15 29C2 24 1 14 3 6c9 1 12 7 12 14zM17 29V17C17 9 21 5 30 3c0 12-3 22-13 26"/>,
 <g fill="none" stroke="currentColor" strokeWidth="3">{[8,15,22].map(y=><path key={y} d={'M2 '+y+'q7-6 14 0t14 0'}/>)}</g>,
 <path d="M1 6h7l9 21h-6zm11 0h6l4 9 4-9h5L21 28z"/>
 ][i]}</svg></span>
}
export function Samples({open}:{open:(id:string)=>void}){
 return <section className="examples"><div className="between"><h2>Sample loans</h2><small>4 fictional cases</small></div>
 <p>Pick a loan to compare its two PDFs.</p>
 {cases.map((c,i)=><div key={c.key} className="loan">
 <button className="caseOpen" onClick={()=>open(c.key)}><Seal i={i}/><span className="caseText"><b>{c.name}</b><small>{c.issue}</small></span><span className="price"><b>{c.loan}</b><small>{c.term} months</small></span><ArrowUpRight/></button>
 <div className="filelinks">{['KFS','Agreement'].map((n,d)=><a key={n} href={offline?'data:application/pdf;base64,'+offline.cases[c.key][d]:'/api/sample/'+c.key+'/'+d} download={c.name.replaceAll(' ','-')+'-'+n+'.pdf'} aria-label={'Download '+c.name+' '+n}><Download/>{n}</a>)}</div>
 </div>)}</section>
}
export function Engraving(){
 return <svg className="engraving" viewBox="0 0 460 220" width="460" height="220" aria-hidden="true" fill="none">
 <circle cx="296" cy="110" r="94" fill="#cce2bb"/>
 <g stroke="#709f85" opacity=".5">{Array.from({length:28},(_,i)=><path key={i} d={'M'+(i*3)+' 218 Q170 '+(44+i*3)+' 314 '+(110+i*4)+'T485 '+(85+i*4)}/>)}</g>
 <g stroke="#d5e6d1" strokeWidth="1.35" fill="#164b40" strokeLinejoin="round">
 <path d="M134 95L264 39l130 56v10H134z"/><path d="M151 94l113-48 113 48zM177 89l87-36 87 36z"/>
 <circle cx="264" cy="75" r="12"/><text x="259" y="81" stroke="none" fill="#fff7dc" fontFamily="Georgia" fontSize="17">₹</text>
 <path d="M142 105h244v10H142zM148 115h232v80H148zM137 195h254v7H137zM126 202h276v7H126zM116 209h296v8H116z"/>
 {Array.from({length:6},(_,i)=><g key={i} transform={'translate('+(151+40*i)+' 115)'}><path d="M0 0h26v5h-3v5h-2l2 60h3v5h2v5h-30v-5h2v-5h3l2-60H3V5H0Z"/><path d="M3 5h20M5 10h16M4 70h18M0 75h26M9 14L7 67m6-53v53m4-53 2 53"/></g>)}
 <path d="M145 110h238" strokeDasharray="3 4"/>
 </g></svg>
}
