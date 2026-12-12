export async function record(finish:(blob:Blob)=>void) {
 if(!navigator.mediaDevices?.getUserMedia)throw Error('Microphone unavailable. Open localhost or type a question.')
 const stream=await navigator.mediaDevices.getUserMedia({audio:true})
 let ctx:AudioContext
 try{ctx=new AudioContext({sampleRate:16000});await ctx.resume()}
 catch(e){stream.getTracks().forEach(t=>t.stop());throw e}
 const mic=ctx.createMediaStreamSource(stream),node=ctx.createScriptProcessor(4096,1,1),samples:number[]=[]
 node.onaudioprocess=e=>{samples.push(...e.inputBuffer.getChannelData(0))}
 mic.connect(node);node.connect(ctx.destination)
 let closed=false
 const timer=setTimeout(()=>stop(),29000)
 function stop(cancel=false){
  if(closed)return
  closed=true;clearTimeout(timer);node.disconnect();mic.disconnect();stream.getTracks().forEach(t=>t.stop());void ctx.close()
  if(cancel)return
  const size=samples.length*2,bytes=new DataView(new ArrayBuffer(44+size))
  function str(p:number,s:string){[...s].forEach((c,i)=>bytes.setUint8(p+i,c.charCodeAt(0)))}
  str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data')
  for(const [p,v] of [[4,size+36],[16,16],[24,16000],[28,32000],[40,size]])bytes.setUint32(p,v,true)
  for(const [p,v] of [[20,1],[22,1],[32,2],[34,16]])bytes.setUint16(p,v,true)
  samples.forEach((v,i)=>bytes.setInt16(44+2*i,Math.max(-1,Math.min(1,v))*32767,true))
  finish(new Blob([bytes],{type:'audio/wav'}))
 }
 return stop
}
