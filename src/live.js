// The print deck and crop tool use the editor's developed, oriented P3 frames.
// Signatures include all adjustments and masks. Never cache by file id alone.
let proofSerialNo=0,proofPlan=0,proofPlanKey='',cropAsset=null,cropRAF=0,cropIntent=null
const surfaceJobs=new Map(),developedFrames=new Map(),surfaceErrors=new Map()
const fullGeometry=opts=>({...opts,crop:0,cx:0,cy:0,ratio:0})
const signatureFor=(f,params=f.d)=>f.id+'|'+JSON.stringify(withoutFinish(params))
let hoverFrame='',hoverTimer=0
function anticipateFrame(button,c=null){
 const key=button?.dataset.key||button?.dataset.id||''
 if(hoverFrame===key)return
 clearTimeout(hoverTimer);hoverFrame=key
 if(!key||key===id||busy)return
 hoverTimer=setTimeout(()=>{
  if(!button.isConnected||busy||key!==(button.dataset.key||button.dataset.id)||c&&coil!==c)return
  const path=c?.r.path||button.closest('.albumUnit')?.dataset.path
  send({op:'anticipate',id:key,path,frame:Number(button.dataset.n??button.dataset.frame),generation:albumGeneration})
 },145)
}
let arrivalLayer=null,arrivalRead=null
function clearArrival(){
 arrivalRead?.abort();arrivalRead=null
 for(const layer of document.querySelectorAll('.arrivalLayer'))layer.remove()
 arrivalLayer=null
}
function finishArrival(){
 if(!arrivalLayer)return
 const layer=arrivalLayer;arrivalLayer=null
 if(flight?.coilRoute){layer.remove();return}
 for(const a of layer.getAnimations())a.cancel()
 if(reduced()||room!=='edit'){layer.remove();return}
 const a=layer.animate([{opacity:1},{opacity:0}],{duration:210*motionFactor(),easing:travelEase})
 a.onfinish=a.oncancel=()=>layer.remove()
}
function updateArrival(f,source=null){
 if(!f||room!=='edit'||f.id!==id||!resetView||!img.hidden)return
 const src=source||developedPhoto(f)
 if(!usable(src))return
 const box=fitRect(editBounds(),aspect(src))
 if(!box)return
 if(arrivalLayer?._source===src){sizeLayer(arrivalLayer,box);return}
 const layer=captureSurface(src,box)
 if(!layer)return
 layer.className='arrivalLayer';layer._source=src
 const old=arrivalLayer;arrivalLayer=layer
 if(old){
  if(reduced()||flight)old.remove()
  else{
   const dissolve=old.animate([{opacity:1},{opacity:0}],{duration:195*motionFactor(),easing:travelEase})
   dissolve.onfinish=dissolve.oncancel=()=>old.remove()
   old.style.zIndex=17
  }
 }
 if(!old&&!reduced()&&!flight)layer.animate([{opacity:0},{opacity:1}],{duration:165*motionFactor(),easing:travelEase})
 resumeTravel()
}
async function receiveArrival(v){
 const f=active()
 if(!f||styleDraft||v.id!==id||v.arrival!==ticket||seq>=v.arrival||!resetView)return
 const key=signatureFor(f)
 arrivalRead?.abort();arrivalRead=new AbortController()
 try{
  const bytes=await readFrame(v.file+'?arrival='+v.arrival,v.w,v.h,arrivalRead.signal)
  if(v.id!==id||v.arrival!==ticket||seq>=v.arrival||!resetView||signatureFor(f)!==key)return
  if(v.camera){
   if(!developedPhoto(f)){
    const layer=p3Surface({bytes,W:v.w,H:v.h})
    if(sheetVisible()&&refreshProof&&!contactMode)previewOnPaper(f,layer)
    else updateArrival(f,layer)
   }
   return
  }
  if(v.rawDraft&&v.interactive&&room==='edit'&&overlay===-1&&!aiMode&&device&&!flight?.handing){
   // A default Bayer preview already has identical comparison and output
   // planes. Let the user start grading it while AHD runs in the background.
   Object.assign(f,{w:v.frameW,h:v.frameH,linearRaw:true,peak:v.peak})
   if(v.autoHDR&&defaultRaw(f)){Object.assign(d,{hdr:true,fill:0,compress:0});f.applied=copy(d)}
   paintPair(bytes,bytes,{w:v.w,h:v.h})
   w=v.w;h=v.h;lastFast=true;frameGeometry=geometryKey(d)
   renderedId=id;resetView=false;clearArrival()
   $('photo').hidden=false;$('loading').hidden=true
   fit();statusText();resumeTravel()
   if([0,5].includes(panel))showPanel()
   return
  }
  if(v.rawDraft){const layer=p3Surface({bytes,W:v.w,H:v.h});if(sheetVisible()&&refreshProof&&!contactMode)previewOnPaper(f,layer);else updateArrival(f,layer);return}
  rememberProof(f,p3Surface({bytes,W:v.w,H:v.h}),Math.max(v.w,v.h),key)
  if(sheetVisible()&&refreshProof)previewOnPaper(f)
  else updateArrival(f)
 }catch{}
}
function warmSurfaces(){
 if(proofPlan)return
 proofPlan=1
 queueMicrotask(()=>{
  proofPlan=0
  const editing=room==='edit',paper=room==='print'||room==='output'
  const center=active(),requested=new Map(),add=(f,limit,fullFrame=false,baked=false)=>{
   if(!f||baked&&bankHit(f))return
   const params=withoutFinish(fullFrame?fullGeometry(f.d):f.d),key=signatureFor(f,params)+(fullFrame?'|full':'')
   const stored=fullFrame?cropAsset:developedFrames.get(f.id)
   if(!baked&&stored?.key===key&&stored.limit>=limit)return
   if((surfaceErrors.get(key)||0)>performance.now())return
   if(!requested.has(key))requested.set(key,{id:f.id,d:params,key,limit,fullFrame,baked,autoHDR:baked&&defaultRaw(f)})
  }
  if(center&&!overview&&(editing||paper)){
   const size=Math.min(3072,Math.max(2304,Math.ceil(Math.max(canvas.clientHeight,canvas.clientWidth)*devicePixelRatio*1.35/256)*256))
   if(editing&&panel===3&&!aiMode){
    const limit=Math.min(previewLimit(),3584)
    if(!cropAsset||cropAsset.key!==signatureFor(center,fullGeometry(d))+'|full')add(center,limit,true)
   }
   if(sheetVisible()&&contactMode){
    const n=+$('perPage').value
    for(const f of sheetRows().slice(sheetIndex*n,(sheetIndex+1)*n))add(f,1280)
   }else if($('showSides').checked||editing){
    const i=sequence.indexOf(center)
    for(const dir of (editing?stepAhead(i):[1,-1])){
     if(Math.abs(dir)>=sequence.length)continue
     const f=adjacent(sequence,i,dir)
     if(!f||f===center)continue
     const bake=editing&&isNegative(f)&&!(f.d.model>=0)
     if(bake||Math.abs(dir)===1)add(f,bake?f._safeSize||previewLimit():size,false,bake)
    }
    if(paper)for(const key of deckKeys)if(key!==id){const extra=recordsById.get(key);if(extra&&!isNegative(extra))add(extra,1280)}
   }
  }
  const fresh=[],keep=[]
  for(const [serial,job] of surfaceJobs){
   const demand=requested.get(job.key)
   // A selected neighbour may still be decoding. Reuse its in-flight proof.
   if((demand&&demand.limit<=job.limit)||(!job.fullFrame&&(paper&&refreshProof||editing&&resetView)&&center?.id===job.id&&signatureFor(center)===job.key)){
    keep.push(serial);requested.delete(job.key)
   }else{surfaceJobs.delete(serial);job.abort?.abort()}
  }
  for(const job of requested.values()){
   const serial=++proofSerialNo
   surfaceJobs.set(serial,job);keep.push(serial)
   fresh.push({id:job.id,d:job.d,serial,limit:job.limit,fullFrame:job.fullFrame,baked:job.baked,autoHDR:job.autoHDR,shared:bridgeEnabled})
  }
  const token=keep.join(',')
  if(token!==proofPlanKey){send({op:'surfaces',new:fresh,keep});proofPlanKey=token}
 })
}
function rememberProof(f,image,limit,key=signatureFor(f)){
 const old=developedFrames.get(f.id)
 if(old?.key===key&&old.limit>limit)return
 developedFrames.delete(f.id);developedFrames.set(f.id,{image,limit,key})
 let area=0
 for(const [id,p] of [...developedFrames].reverse()){
  area+=p.image.width*p.image.height
  if(area>56000000||developedFrames.size>20&&area>45000000)developedFrames.delete(id)
 }
 while(developedFrames.size>20)developedFrames.delete(developedFrames.keys().next().value)
}
function developedPhoto(f){
 const p=developedFrames.get(f.id)
 return p?.key===signatureFor(f)?p.image:null
}
async function receiveSurface(v){
 const job=surfaceJobs.get(v.surface)
 try{
  if(!job||v.id!==job.id)return
  if(v.failed)throw Error(v.failed)
  job.abort=new AbortController()
  const load=name=>readFrame(name+'?proof='+v.surface,v.w,v.h,job.abort.signal)
  const [bytes,orig]=await Promise.all([load(v.file),v.base?load(v.base):null])
  if(!surfaceJobs.has(v.surface))return
  const f=recordsById.get(v.id)
  if(!f)return
  if(job.fullFrame){
   if(room!=='edit'||panel!==3||id!==v.id||signatureFor(f,fullGeometry(d))+'|full'!==job.key)return
   installCropAsset({bytes,orig,W:v.w,H:v.h,key:job.key,limit:job.limit})
   return
  }
  if(job.key!==signatureFor(f))return
  if(v.baked&&!v.baked.whole)bankView(f,job.key,orig||bytes,bytes,{w:v.w,h:v.h,hist:v.baked.hist,peakEV:v.baked.peakEV},v.baked)
  rememberProof(f,p3Surface({bytes,W:v.w,H:v.h}),job.limit,job.key)
  if(id===v.id&&refreshProof&&sheetVisible())previewOnPaper(f)
  if(sheetVisible()&&contactMode)contactPaint.get(v.id)?.(developedPhoto(f))
  else if(deckKeys.has(v.id))queueWings()
  if(id===v.id&&room==='edit'&&resetView)updateArrival(f)
 }catch(err){
  if(job&&err?.name!=='AbortError'){
   if(surfaceErrors.size>20)surfaceErrors.clear()
   surfaceErrors.set(job.key,performance.now()+(v.failed==="busy"?700:12000))
  }
 }finally{
  surfaceJobs.delete(v.surface)
  if(v.file)send({op:'releaseProof',serial:v.surface})
 }
}
function installCropAsset(asset){
 cropAsset=asset
 // Prime these two textures only once. Motion subsequently changes one matrix.
 if(panel!==3||room!=='edit')return
 const layer=$('cropLive')
 try{
  paintFrame('cropPlain',asset.orig,asset.W,asset.H,!!d.hdr)
  paintFrame('cropGrade',asset.bytes,asset.W,asset.H,!!d.hdr)
  if(cropIntent)moveCrop()
 }catch{cropAsset=null;layer.hidden=true}
}
function freeCrop(){
 stopCrop()
 cropAsset=null
 for(const name of ['cropGrade','cropPlain']){
  const c=$(name)
  if(c._setup){const ctx=c.getContext('webgpu');ctx._frame?.destroy();ctx._frame=ctx._last=null}
  c._pixels=null;c.width=c.height=1
 }
}
function stopCrop(){
 cancelAnimationFrame(cropRAF);cropRAF=0;cropIntent=null
 $('cropLive').hidden=true
 img.classList.remove('cropping')
}
function prepareCrop(){
 if(panel!==3||room!=='edit'||!id)return
 const key=signatureFor(active(),fullGeometry(d))+'|full'
 if(cropAsset?.key===key)return
 if(cropAsset)freeCrop()
 if(sampleBuffer&&seq===ticket&&!lastFast&&renderedId===id&&!d.crop&&!d.ratio&&$('orig')._pixels&&overlay===-1&&!whole){
  installCropAsset({...sampleBuffer,key,limit:Math.max(sampleBuffer.W,sampleBuffer.H),orig:$('orig')._pixels})
 }
 warmSurfaces()
}
function liveCrop(){
 if(room!=='edit'||panel!==3||!id||aiMode)return false
 if(cropIntent)cropIntent.baseline=ticket
 if(!cropIntent){
  prepareCrop()
  cropIntent={id,baseline:ticket}
  clearDetail()
  if(!cropAsset){
   const f=active(),photo=preparedPhoto({...f,d:fullGeometry(d)})
   if(usable(photo)){
    const c=$('cropProxy')
    c.width=photo.naturalWidth||photo.width;c.height=photo.naturalHeight||photo.height
    c.getContext('2d',{colorSpace:'display-p3'}).drawImage(photo,0,0)
    cropIntent.proxy=true
   }
  }
 }
 if(!cropRAF)cropRAF=requestAnimationFrame(moveCrop)
 return true
}
function moveCrop(){
 cropRAF=0
 if(!cropIntent||cropIntent.id!==id||room!=='edit')return
 const layer=$('cropLive'),[W,H]=outputSize(false)
 const label=$('cropDims')
 if(label)label.textContent=W+' × '+H
 txt('zoom',Math.round(w*z/W*100)+'%')
 if(!cropAsset&&!cropIntent.proxy)return
 const file=active()
 let sw=file.w||cropAsset?.W,sh=file.h||cropAsset?.H
 if(!sw||!sh)return
 if(file.w&&d.rotation%2)[sw,sh]=[sh,sw]
 const x=(sw-W)*((d.cx||0)+100)/200,y=(sh-H)*((d.cy||0)+100)/200
 const sx=sw/W,sy=sh/H
 const view=layer.firstElementChild
 view.style.transform='translate3d('+(-100*x/W)+'%,'+(-100*y/H)+'%,0) scale('+sx+','+sy+')'
 $('cropProxy').hidden=!!cropAsset
 $('cropGrade').hidden=!cropAsset||peek
 $('cropPlain').hidden=!cropAsset
 $('cropGrade').style.clipPath=split?'inset(0 0 0 '+(100*(x+W*parseFloat($('divider').style.left||50)/100)/sw)+'%)':''
 layer.hidden=false;img.classList.add('cropping')
}
function endCropOnFrame(t){
 if(cropIntent&&t===ticket&&t>cropIntent.baseline)stopCrop()
}


// Treat a drag as one edit. Use the thumb's actual travel rather than the
// element's border box. Native arrow keys still work without a pointer.
function trackRange(r,n,key){
 const nativeStep=+r.step||1
 const fine=['crop','cx','cy'].includes(key)?0.01:Math.min(nativeStep,.1)
 const continuous=!['steps','seed','patch','genSize','model','film','preset','paper','up','amountSteps'].includes(key)
 if(!continuous)return
 r.step=n.step=String(fine)
 let tracking=null
 const write=value=>{
  const before=r.value
  r.value=String(cap(value,+r.min,+r.max))
  if(before!==r.value)r.dispatchEvent(new Event('input',{bubbles:true}))
 }
 const move=e=>{
  const q=tracking
  if(!q||e.pointerId!==q.pid)return
  const p=e.getCoalescedEvents?.()?.at(-1)||e
  const delta=(p.clientX-q.x)*q.factor*(e.shiftKey?.1:1)
  q.value=cap(q.value+delta,+r.min,+r.max);q.x=p.clientX;write(q.value)
 }
 const end=e=>{
  if(tracking&&e.pointerId===tracking.pid){
   if(e.type==='pointerup')move(e)
   tracking=null;r.onchange()
  }
 }
 r.addEventListener('pointerdown',e=>{
  if(e.button||tracking||r.disabled||!e.isPrimary)return
  e.preventDefault();r.focus({preventScroll:true})
  const b=getBox(r),size=parseFloat(getComputedStyle(r).getPropertyValue('--thumb'))||12
  const factor=(r.max-r.min)/Math.max(1,b.width-size)
  const value=+r.min+(e.clientX-b.left-size/2)*factor
  const near=Math.abs(value-r.value)<=size*factor*.55
  tracking={pid:e.pointerId,x:e.clientX,factor,value:near?+r.value:value}
  r.setPointerCapture(e.pointerId)
  if(!near)write(value)
 })
 r.addEventListener('pointermove',move)
 for(const name of ['pointerup','pointercancel','lostpointercapture'])r.addEventListener(name,end)
 r.addEventListener('keydown',e=>{
  const dir={ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1}[e.key]
  if(!dir||e.ctrlKey||e.altKey||e.metaKey)return
  e.preventDefault();e.stopPropagation()
  write(+r.value+dir*(e.shiftKey?fine:nativeStep))
 })
 r.addEventListener('keyup',e=>{if(e.key.startsWith('Arrow'))r.onchange()})
 r.addEventListener('blur',()=>{if(!tracking)r.onchange()})
}


// A direct, texture-resident path for the interactive develop pass. Equations
// follow photo.color_table / process. The authoritative pass is still RGB16.
let liveGPU=null,frameGeometry=''
function geometryKey(opts){
 return [opts.rotation||0,!!opts.flip,opts.crop||0,opts.ratio||0,opts.cx||0,opts.cy||0].join('/')
}
async function primeLiveGPU(gpu){
 if(!gpu)return
 try{
  const shader=gpu.createShaderModule({code:`
   @vertex fn vs(@builtin(vertex_index) n:u32)->@builtin(position) vec4f{
    let xy=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
    return vec4f(xy[n],0.,1.);
   }
   struct Params{wb:vec4f,zone:vec4f,light:vec4f,color:vec4f,edge:vec4f,shade:vec4f,mid:vec4f,lit:vec4f,hdr:vec4f,raw:vec4f}
   @group(0) @binding(0) var photo:texture_2d<u32>;
   @group(0) @binding(1) var<uniform> u:Params;
   @group(0) @binding(2) var<storage,read> curve:array<f32>;
   fn applyCurve(c:f32,offset:u32)->f32{
    let f=clamp(c,0.,1.)*4095.;
    let i=min(4094u,u32(f));
    return mix(curve[offset+i],curve[offset+i+1u],f-f32(i));
   }
   fn cube3(x:f32)->f32{return x*x*x;}
   fn pow4(x:f32)->f32{return x*x*x*x;}
   @fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{
    let pix=vec4f(textureLoad(photo,vec2i(p.xy),0))/65535.;
    let Y=vec3f(.2289746,.6917385,.0792869);
    var a=pix.rgb*u.wb.xyz;
    var sourceGain=pix.a*4.;
    if(u.raw.x>0.){
     // The original texture carries the default shoulder plus its inverse
     // gain. Reconstruct scene-linear RGB before WB and exposure.
     let scene=select(pow((pix.rgb+.055)/1.055,vec3f(2.4)),pix.rgb/12.92,pix.rgb<=vec3f(.04045))*exp2(sourceGain)*u.wb.xyz;
     let peak=max(scene.x,max(scene.y,scene.z));
     let lift=exp2(u.raw.y*1.6*peak/(peak+.65));
     let over=max(0.,peak*lift-u.raw.x);
     let ratio=1.-over/(1.-u.raw.x+over)*over/max(1e-8,peak*lift);
     let rgb=max(scene*(lift*ratio),vec3f(0.));
     a=select(1.055*pow(rgb,vec3f(1./2.4))-.055,12.92*rgb,rgb<=vec3f(.0031308));
     sourceGain=-log2(max(ratio,.0625));
    }
    let y=clamp(dot(a,Y),0.,1.);
    let m=1.-y;
    var g=(u.zone.x*cube3(m)+u.zone.y*cube3(y))*y*m*2.7;
    g+=u.zone.z*cube3(4.*y*m)*.27+u.zone.w*pow4(y)*.22+u.light.x*pow4(m)*.16;
    g+=(u.light.y*.9+u.light.z*.45)*(y-.46)*(1.-(y-.5)*(y-.5)*3.2)-u.light.z*.045;
    a+=vec3f(g);
    let chroma=clamp(max(a.r,max(a.g,a.b))-min(a.r,min(a.g,a.b)),0.,1.);
    a+=(a-vec3f(dot(a,vec3f(1./3.))))*(u.color.x+u.color.y*(1.-chroma)*.9);
    let level=clamp(dot(a,Y),0.,1.);
    let t=clamp(level+u.color.z*.28,0.,1.);
    let band=1.-abs(t*2.-1.);
    let zones=band*band;
    a+=((u.shade.rgb*(1.-t)+u.lit.rgb*t)*(1.-zones)+u.mid.rgb*zones)*(.32*sqrt(4.*level*(1.-level)));
    a=clamp(a+(vec3f(.11)-a*.1)*u.light.w,vec3f(0.),vec3f(1.));
    if(u.edge.w>0.){a=vec3f(applyCurve(a.r,0u),applyCurve(a.g,4096u),applyCurve(a.b,8192u));}
    let coord=(p.xy-vec2f(.5))/max(vec2f(textureDimensions(photo))-vec2f(1.),vec2f(1.))*2.-vec2f(1.);
    let radius=clamp((dot(coord,coord)-u.edge.y)/(1.-u.edge.y*.5),0.,2.);
    var c=clamp(a*(1.-pow(radius,u.edge.z)*u.edge.x),vec3f(0.),vec3f(1.));
    let lum=dot(c,Y);
    let gain=min(4.,u.hdr.x*select(sourceGain,smoothstep(.42,.98,lum)*u.hdr.y,u.hdr.y>0.));
    let sc=1.+u.hdr.w*(1.-lum)*(1.-lum)*1.7+u.hdr.z*(.105*gain-.215*cube3(lum));
    c=clamp(c*sc,vec3f(0.),vec3f(1.));
    let lin=select(pow((c+.055)/1.055,vec3f(2.4)),c/12.92,c<=vec3f(.04045));
    let value=lin*exp2(gain*u.wb.w);
    return vec4f(select(1.055*pow(value,vec3f(1./2.4))-.055,12.92*value,value<=vec3f(.0031308)),1.);
   }`})
  const pipe=await gpu.createRenderPipelineAsync({layout:'auto',vertex:{module:shader,entryPoint:'vs'},fragment:{module:shader,entryPoint:'fs',targets:[{format:'rgba16float'}]}})
  if(device!==gpu)return
  liveGPU={gpu,pipe,curves:gpu.createBuffer({size:49152,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),buffer:gpu.createBuffer({size:160,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})}
 }catch(e){console.warn('Interactive shader',e)}
}
function zoneColor(k,def){
 const hue=(d[k+'Hue']??def)/60,power=(d[k+'Chroma']||0)*.01
 const rgb=[0,4,2].map(n=>cap(Math.abs((hue+n)%6-3)-1))
 const y=rgb[0]*.2289746+rgb[1]*.6917385+rgb[2]*.0792869
 return [...rgb.map(c=>(c-y)*power),0]
}
function liveGrade(tile=false){
 const raw=active()?.linearRaw
 if(isNegative(active())&&!raw)return false
 const g=liveGPU,orig=$(tile?'tileB':'orig'),target=$(tile?'tileA':'out')
 if(!g||!device||g.gpu!==device||!$('gpuPreview').checked||![0,5,7].includes(panel)||room!=='edit'||renderedId!==id||
    !orig._setup||!target._setup||!orig._pixels||resetView||frameGeometry!==geometryKey(d)||whole||aiMode||overlay!==-1||inspectExposure||gamutWarning||
    d.rollLook||d.film&&d.amount||d.stats&&d.match||d.masks?.length||d.palette||d.emulsion||
    ['grain','glow','sharp','noise','clarity','texture','chromaNoise','green','orange','blue'].some(k=>d[k])||
    Object.keys(d).some(k=>k.startsWith('hsl')&&d[k]))return false
 try{
  const src=orig.getContext('webgpu')._frame
  if(!src||src.width!==target.width||src.height!==target.height)return false
  if(g.source!==src){
   g.bind=device.createBindGroup({layout:g.pipe.getBindGroupLayout(0),entries:[{binding:0,resource:src.createView()},{binding:1,resource:{buffer:g.buffer}},{binding:2,resource:{buffer:g.curves}}]})
   g.source=src
  }
  if(d.curves)refreshCurves(g)
  const v=k=>(d[k]||0)*.01,ev=(d.ev||0)/2.2,a=v('warm')*.22,b=v('tint')
  const feather=1.6*2**((50-(d.vFeather??50))/39)
  const data=new Float32Array([
   ...(raw?[2**((d.ev||0)+v('warm')*.48+b*.13),2**((d.ev||0)-b*.33),2**((d.ev||0)-v('warm')*.48+b*.09)]:[2**(ev+a+b*.06),2**(ev-b*.15),2**(ev-a+b*.04)]),extended&&d.hdr?1:0,
   v('shadow'),raw?0:v('high'),v('mid'),v('white'),v('black'),v('contrast'),v('haze'),v('fade'),
   v('sat'),v('vib'),v('colorBalance'),0,v('vignette')*.2*2**(1.6-feather),((d.vCenter??50)-50)*.012,feather,d.curves?1:0,
   ...zoneColor('sh',215),...zoneColor('md',35),...zoneColor('hi',48),
   d.hdr?(d.strength??100)/100:0,!raw&&(d.synthetic||!(active()?.peak>1))?(d.headroom??1.5):0,
   d.hdr?(d.compress??(raw?0:42))/100:0,d.hdr?(d.fill??(raw?0:18))/100:0,
   raw ? .84-.0068*(d.rawRecovery??50) : 0,v('high'),0,0
  ])
  device.queue.writeBuffer(g.buffer,0,data)
  const encoder=device.createCommandEncoder()
  const pass=encoder.beginRenderPass({colorAttachments:[{view:target.getContext('webgpu').getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]})
  pass.setPipeline(g.pipe);pass.setBindGroup(0,g.bind);pass.draw(3);pass.end()
  device.queue.submit([encoder.finish()])
  txt('perf','GPU');return true
 }catch(e){liveGPU=null;return false}
}

// The same monotone Hermite tangents as the curve editor and final renderer.
function curveSampler(points){
 if(!points?.length)return x=>x
 const slopes=points.slice(1).map(([x,y],i)=>(y-points[i][1])/(x-points[i][0]))
 const tangents=points.map((_,i)=>{
  const l=slopes[i-1],r=slopes[i]
  return !i?r:i===points.length-1?l:l*r>0?2*l*r/(l+r):0
 })
 return x=>{
  let i=0
  while(i<points.length-2&&x>points[i+1][0])i++
  const a=points[i],b=points[i+1],step=b[0]-a[0],t=cap((x-a[0])/step)
  return a[1]+(b[1]-a[1])*t*t*(3-2*t)+step*t*(1-t)*((1-t)*tangents[i]-t*tangents[i+1])
 }
}
function refreshCurves(g){
 const key=JSON.stringify(d.curves)
 if(key===g.curveKey)return
 const table=new Float32Array(4096*3),master=curveSampler(d.curves.rgb)
 const channels=['r','g','b'].map(k=>curveSampler(d.curves[k]))
 for(let i=0;i<4096;i++){
  const y=master(i/4095)
  for(let n=0;n<3;n++)table[n*4096+i]=cap(channels[n](y))
 }
 device.queue.writeBuffer(g.curves,0,table);g.curveKey=key
}

