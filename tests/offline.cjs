// Node 24 test for the PDF.js browser pipeline. No app server or external API.
const fs=require('node:fs'),esbuild=require('esbuild'),assert=require('node:assert/strict')
const html=fs.readFileSync('KFS-Proof-Dashboard.html','utf8')
global.KFS_FILES=JSON.parse(html.split('window.KFS_FILES=')[1].split(';</script>')[0])
const canvas=require('@napi-rs/canvas')
for(const k of ['DOMMatrix','ImageData','Path2D'])global[k]=canvas[k]
// Node does not import blob: URLs. Use the same embedded bytes via data: instead.
let src=fs.readFileSync('frontend/offline.ts','utf8').replace('return await import(url)',"return await import('data:text/javascript;base64,'+data)")
const m={}
Function('module',esbuild.transformSync(src,{loader:'ts',format:'cjs'}).code)(m)
const {runLocal,respond,release}=m.exports
;(async()=>{
 for(const [k,net,total] of [['sample',9500000,10800000],['clean',7350000,8000000],['conflict',null,28560000],['missing',14700000,null]]){
  const r=await runLocal(k,[],()=>{})
  assert.equal(r.net,net)
  assert.equal(r.total,total)
  if(k==='sample'){
   assert.equal(r.scenarios.length,3)
   assert.match(respond(r,'switch','50000').msg,/₹2,000/)
   assert.equal(r.fees[1].refs[0].page,2)
   assert(r.fees[1].refs[0].box[2]>0)
  }
  const files=global.KFS_FILES.cases[k].map(b=>new File([Buffer.from(b,'base64')],'test.pdf'))
  const uploaded=await runLocal(undefined,files,()=>{})
  assert.equal(uploaded.net,net)
  assert.equal(uploaded.total,total)
  console.log(k,'embedded and upload paths passed')
 }
 release()
})().catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1})
