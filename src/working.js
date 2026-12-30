// Editor working set. Only JS-owned RGB16 + gain planes can survive a bridge release.
const developedRAM=new Map()
let ramBudget=768,expectedView=null,scanDirection=1,scanIndex=-1
function defaultRaw(f){
 return isNegative(f)&&!f.locked&&f.d.hdr===undefined&&Object.keys(f.d).every(k=>k==='rating'||k==='rollLook')&&!changed(f)
}
function bankView(f,key,a,b,v,metadata=null){
 const limit=f._safeSize||previewLimit()
 if(metadata?.budget)ramBudget=metadata.budget
 developedRAM.delete(f.id)
 const n=a.byteLength+(a===b?0:b.byteLength)
 developedRAM.set(f.id,{key,limit,a,b,n,w:v.w,h:v.h,hist:v.hist,peakEV:v.peakEV,metadata})
 if(metadata&&device&&room==="edit"){warmTexture(b,v.w,v.h);trimTextures()}
 let used=0
 for(const [k,item] of [...developedRAM].reverse()){
  used+=item.n
  if(used>ramBudget*1048576||!recordsById.has(k))developedRAM.delete(k)
 }
}
function bankHit(f){
 const v=developedRAM.get(f.id)
 return v&&v.key===signatureFor(f)&&v.limit===(f._safeSize||previewLimit())&&(!v.metadata?.autoHDR||defaultRaw(f))?v:null
}
function recallPreview(){
 expectedView=null
 if(!resetView||styleDraft||whole||aiMode||overlay!==-1||!isNegative(active())||d.model>=0)return false
 const v=bankHit(active())
 if(!v)return false
 expectedView=v
 send({op:'verifyPreview',id,ticket})
 return true
}
function verifiedPreview(msg){
 if(msg.id!==id||msg.verified!==ticket)return
 const f=active(),v=expectedView
 expectedView=null
 ramBudget=msg.budget||ramBudget
 if(!v||!msg.valid||bankHit(f)!==v){developedRAM.delete(id);render();return}
 const m=v.metadata
 if(m){
  const proof=developedFrames.get(f.id)
  Object.assign(f,{w:m.w,h:m.h,meta:m.exif,peak:m.peak,linearRaw:true})
  if(m.autoHDR){Object.assign(d,{hdr:true,fill:0,compress:0});f.applied=copy(d)}
  if(proof?.key===v.key)proof.key=signatureFor(f)
  txt('meta',m.exif);statusText()
  if([2,5,6].includes(panel))showPanel()
 }
 bankView(f,signatureFor(f),v.a,v.b,v)
 receive({render:ticket,id,recalled:v,version:-ticket-10,fast:false,whole:false,hist:v.hist,peakEV:v.peakEV,w:v.w,h:v.h,ms:0})
}
let warmAfter=0,warmAgain=0
function stepAhead(index){
 if(index!==scanIndex){
  if(scanIndex>=0)scanDirection=(index>scanIndex?1:-1)*(Math.abs(index-scanIndex)>sequence.length/2?-1:1)
  if(scanIndex<0){warmAfter=performance.now()+1500;clearTimeout(warmAgain);warmAgain=setTimeout(warmSurfaces,1520)}
  scanIndex=index
 }
 if(performance.now()<warmAfter)return [scanDirection]
 return ramBudget<256?[scanDirection]:[1,2,-1,3,4,5].map(i=>i*scanDirection)
}
// Share immutable RGB16 negatives between neighbouring views. Recycle the
// least recently used GPU resources first. Active attachments are pinned.
const residentTextures=new Map()
function trimTextures(budget=720*1048576){
 const active=new Set(['orig','out'].map(k=>$(k)._setup&&$(k).getContext('webgpu')._frame))
 let bytes=0
 for(const [data,entry] of [...residentTextures].reverse()){
  bytes+=data.byteLength
  if(!active.has(entry.tex)&&(bytes>budget||entry.gpu!==device)){
   residentTextures.delete(data);entry.tex.destroy()
  }
 }
}
function warmTexture(data,width,height){
 if(!device||!$('gpuPreview').checked||ramBudget<512||data.byteLength>110000000)return
 let item=residentTextures.get(data)
 if(item&&item.gpu===device&&item.tex.width===width&&item.tex.height===height){
  residentTextures.delete(data);residentTextures.set(data,item);return item.tex
 }
 const tex=device.createTexture({size:[width,height],format:'rgba16uint',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
 uploadRGB(tex,data,width,height)
 residentTextures.set(data,{gpu:device,tex})
 return tex
}
function uploadRGB(tex,data,width,height){
 const rows=Math.max(1,Math.floor(surfacePart/(width*8)))
 for(let y=0;y<height;y+=rows){
  const n=Math.min(rows,height-y)
  device.queue.writeTexture({texture:tex,origin:[0,y,0]},data.subarray(y*width*4,(y+n)*width*4),{bytesPerRow:width*8},[width,n])
 }
}
