let pickRegion=false,inspectExposure=0,frameStats=null,gamutWarning=false
let monitorStatus='SDR',screenInfo=[],hdrWanted=true,extended=false,device,pipeline,outputMode='init',proof=0,driverError='',whole=false
const dynamicRange=matchMedia('(dynamic-range: high)')
function describeScreen(){
 const win=screenInfo.find(s=>s.enabled)||screenInfo[0]
 const data={windows:screenInfo,webgpu:!!device,high:dynamicRange.matches,mode:outputMode,proof,driverError}
 send({op:'diagnostic',info:data})
 const label=extended?'HDR 实时':(win?.enabled?'SDR 预览':win?.capable?'HDR 未开启':'SDR 映射')
 monitorStatus=label
 txt('deviceName',win?.monitor||'当前显示器')
 txt('deviceMode',win?(win.bits+' bpc · '+(win.enabled?'Windows HDR':win.capable?'Windows HDR 未开启':win.mode===1?'Windows 广色域':'Windows SDR')):'显示状态未知')
 txt('surface',outputMode==='fallback'?'兼容显示 · SDR':device?'Display P3 · RGBA16F':'正在检测图形设备')
 txt('dstatus',!hdrWanted?'已手动选择 SDR 映射':extended?'支持亮度超过 SDR 白点的实时预览。':!win?.capable?'当前连接没有向 Windows 报告 HDR 能力。可继续编辑并导出 HDR 文件。':!win.enabled?'请在 Windows 显示设置中启用 HDR。':'当前窗口未获得 HDR 输出，已使用 SDR 映射。')
 $('hdrDisplay').checked=hdrWanted
}
let graphicsGate=Promise.resolve()
async function initGraphics(){
 try{
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'})
  if(!adapter)throw Error('WebGPU unavailable')
  const gpu=await adapter.requestDevice()
  const shader=gpu.createShaderModule({code:`
  @vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
   let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
   return vec4f(p[i],0,1);
  }
  @group(0) @binding(0) var sourceTex:texture_2d<u32>;
  struct Tuning { display:vec4f, tone:vec4f }
  @group(0) @binding(1) var<uniform> config:Tuning;
  @fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f {
   let pixel=vec4f(textureLoad(sourceTex,vec2i(pos.xy),0))/65535.0;
   let opts=config.display;
   var p=pixel.rgb;
   var gain=pixel.a*4.;
   if(config.tone.w>0.){
    gain=clamp(gain*config.tone.x,0.,4.);
    let y=dot(p,vec3f(.2289746,.6917385,.0792869));
    let scale=1.+config.tone.z*(1.-y)*(1.-y)*1.7+config.tone.y*(.105*gain-.215*y*y*y);
    p=round(clamp(p*scale,vec3f(0.),vec3f(1.))*65535.)/65535.;
   }
   let linear=select(pow((p+0.055)/1.055,vec3f(2.4)),p/12.92,p<=vec3f(0.04045));
   let value=linear*exp2(gain*opts.x+opts.y);
   let stripe=((u32(pos.x)+u32(pos.y))/9u)%2u;
   if(opts.z>0.5 && stripe==0u){
    if(max(p.r,max(p.g,p.b))>0.9999){return vec4f(1,0.2,0.28,1);}
    if(max(p.r,max(p.g,p.b))<0.001){return vec4f(0.18,0.53,1,1);}
   }
   let outColor=select(1.055*pow(value,vec3f(1.0/2.4))-0.055,12.92*value,value<=vec3f(0.0031308));
   return vec4f(outColor,1);
  }`})
  pipeline=await gpu.createRenderPipelineAsync({layout:'auto',vertex:{module:shader,entryPoint:'vs'},fragment:{module:shader,entryPoint:'fs',targets:[{format:'rgba16float'}]}})
  device=gpu;primeLiveGPU(gpu)
  device.lost.then(()=>{driverError='GPU reset';device=null;refreshSurface()})
  const sample=document.createElement('canvas');sample.width=sample.height=1
  const ctx=sample.getContext('webgpu')
  configure(ctx,true)
  if(ctx.getConfiguration?.()?.toneMapping?.mode!=='extended')throw Error('extended canvas unavailable')
  const buffer=device.createBuffer({size:256,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
  dispatch(ctx,1,1,new Uint16Array([65535,65535,65535,32768]),true,buffer)
  await buffer.mapAsync(GPUMapMode.READ)
  const half=new Uint16Array(buffer.getMappedRange())[0]
  proof=+((1+(half&1023)/1024)*2**((half>>10)-15)).toFixed(3)
  buffer.unmap();buffer.destroy();ctx.unconfigure()
 }catch(e){driverError=String(e);if(!pipeline)device=null}
 refreshSurface()
}
function configure(ctx,hdr){
 ctx.configure({device,format:'rgba16float',alphaMode:'opaque',colorSpace:'display-p3',toneMapping:{mode:hdr?'extended':'standard'},usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})
}
function dispatch(ctx,width,height,bytes,hdr,readback,ev=0,warn=false,tone=null){
 let tex=ctx._frame
 const bank=developedRAM.get(id)
 if(!readback&&['orig','out'].includes(ctx.canvas.id)&&bank&&(bytes===bank.a||bytes===bank.b)&&width===bank.w&&height===bank.h){
  const ready=warmTexture(bytes,width,height)
  if(ready){
   if(tex!==ready&&!ctx._shared)tex?.destroy()
   tex=ctx._frame=ready;ctx._shared=true;ctx._last=bytes
  }
 }
 if(!tex||tex.width!==width||tex.height!==height||(ctx._shared&&ctx._last!==bytes)){
  if(!ctx._shared)tex?.destroy()
  ctx._shared=false;ctx._last=null
  tex=ctx._frame=device.createTexture({size:[width,height],format:'rgba16uint',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
 }
 if(ctx._last!==bytes){uploadRGB(tex,bytes,width,height);ctx._last=bytes}
 const uniform=ctx._uniform??=device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
 device.queue.writeBuffer(uniform,0,new Float32Array([hdr?1:0,ev,warn?1:0,0,...(tone||[0,0,0,0])]))
 if(ctx._bound!==tex){
  ctx._bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:tex.createView()},{binding:1,resource:{buffer:uniform}}]})
  ctx._bound=tex
 }
 const binds=ctx._bind
 const dest=ctx.getCurrentTexture(),encoder=device.createCommandEncoder()
 const pass=encoder.beginRenderPass({colorAttachments:[{view:dest.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]})
 pass.setPipeline(pipeline);pass.setBindGroup(0,binds);pass.draw(3);pass.end()
 if(readback)encoder.copyTextureToBuffer({texture:dest},{buffer:readback,bytesPerRow:256},[1,1])
 device.queue.submit([encoder.finish()]);if(readback){tex.destroy();uniform.destroy();ctx._uniform=null}
}
function refreshSurface(){
 const old=outputMode
 extended=!!(hdrWanted&&device&&proof>1&&dynamicRange.matches&&screenInfo.some(x=>x.enabled))
 outputMode=device?(extended?'extended':'standard'):'fallback'
 describeScreen()
 if(old!==outputMode&&id){freeCrop();inspectExposure=0;sourceVersion=-1;showPanel();render()}
}
const surfacePart=8*1024*1024
let previewTransfer=null,baseTransfer=null
let frameSerial=0,bridgeEnabled=!!window.chrome?.webview?.releaseBuffer
const inFlightFrames=new Map(),shownMappings=new Set()
function retireMappings(bytes){
 if(bytes)shownMappings.add(bytes)
 for(const a of shownMappings){
  if(a===$('out')._pixels||a===sampleBuffer?.bytes)continue
  shownMappings.delete(a)
  window.chrome.webview.releaseBuffer(a.buffer)
 }
}
function frameUnavailable(i){
 const request=inFlightFrames.get(i)
 if(!request)return
 inFlightFrames.delete(i);clearTimeout(request.timer);request.resolve(null)
}
if(bridgeEnabled)window.chrome.webview.addEventListener('sharedbufferreceived',event=>{
 const i=event.additionalData?.luma,request=inFlightFrames.get(i)
 const buf=event.getBuffer(),v=event.additionalData?.preview
 if(v){
  try{
   if(buf.byteLength===v.w*v.h*8){
    if(v.diskHit&&v.same)v.diskPixels=new Uint16Array(buf).slice()
    else if(!v.same)v.payload=new Uint16Array(buf)
   }
   receive(v)
  }finally{if(!v.claimed)window.chrome.webview.releaseBuffer(buf)}
  return
 }
 try{
  if(!request)return
  // The original, inspector and loupe retain this image after presentation.
  // Keep the JS-owned copy and release the native mapping immediately.
  if(request.signal?.aborted)request.resolve(null)
  else if(request.dest){
   if(request.dest.byteLength===buf.byteLength){
    request.dest.set(new Uint8Array(buf));request.resolve(request.dest)
   }else request.resolve(null)
  }else request.resolve(new Uint8Array(buf).slice().buffer)
 }finally{
  window.chrome.webview.releaseBuffer(buf)
  if(request){inFlightFrames.delete(i);clearTimeout(request.timer)}
 }
})
function nativePixels(name,part,signal,dest){
 return new Promise(resolve=>{
  const serial=++frameSerial
  const timer=setTimeout(()=>{bridgeEnabled=false;frameUnavailable(serial)},600)
  inFlightFrames.set(serial,{resolve,timer,signal,dest})
  send({op:'frameBuffer',file:name.split('?')[0],serial,part})
 })
}
async function readFrame(name,width,height,signal){
 const bytes=width*height*8
 const get=async (suffix,part=0,dest=null)=>{
  if(bridgeEnabled){
   signal?.throwIfAborted()
   const chunk=await nativePixels(name,part,signal,dest)
   signal?.throwIfAborted()
   if(chunk)return chunk
  }
  return (await fetch('/'+name+suffix,{signal,cache:'no-store'})).arrayBuffer()
 }
 if(bytes<=surfacePart){
  const buf=await get('')
  if(buf.byteLength!==bytes)throw Error('Incomplete preview')
  return new Uint16Array(buf)
 }
 const dst=new Uint8Array(bytes),sep=name.includes('?')?'&':'?'
 let next=0
 const part=async()=>{
  while(next*surfacePart<bytes){
   const i=next++,offset=i*surfacePart
   const dest=dst.subarray(offset,offset+surfacePart)
   const buf=await get(sep+'part='+i,i,dest)
   if(buf===dest)continue
   if(buf.byteLength!==Math.min(surfacePart,bytes-offset))throw Error('Incomplete preview part')
   dst.set(new Uint8Array(buf),offset)
  }
 }
 await Promise.all([part(),part()])
 return new Uint16Array(dst.buffer)
}
// Once masks, skin and LUT have been developed, varying RAW HDR only
// needs one fragment pass. Any upstream edit invalidates this exact signature.
const toneRequests=new Map()
let rawToneFrame=null
function rawToneKey(p){
 if(!device||!pipeline||!$('gpuPreview').checked||room!=='edit'||panel!==5||!p.hdr||!active()?.linearRaw||overlay!==-1||whole||aiMode||styleDraft||resetView||inspectExposure||gamutWarning||p.masks?.some(m=>m.boost))return ''
 const {strength,compress,fill,...rest}=p
 return signatureFor(active(),rest)
}
function toneParams(p){return [(p.strength??100)/100,(p.compress||0)/100,(p.fill||0)/100,1]}
function tryTone(){
 if(!rawToneFrame||rawToneFrame.key!==rawToneKey(d))return false
 const out=$('out'),ctx=out._setup&&out.getContext('webgpu')
 if(!ctx||ctx._last!==rawToneFrame.bytes||ctx._frame?.width!==out.width||ctx._frame.height!==out.height)return false
 try{
  dispatch(ctx,out.width,out.height,rawToneFrame.bytes,extended,null,0,false,toneParams(d))
  txt('perf','GPU');return true
 }catch{rawToneFrame=null;return false}
}
function releaseSurfaces(){
 freeMaterial()
 rawToneFrame=null;toneRequests.clear()
 recentBases.clear()
 previewTransfer?.abort();baseTransfer?.abort()
 sourceVersion=-1;sourceFrame=null
 for(const key of ['orig','out','tileB','tileA']){
  const surface=$(key)
  if(!surface._setup){surface._pixels=null;continue}
  const ctx=surface.getContext('webgpu')
  if(!ctx._shared)ctx._frame?.destroy()
  ctx._shared=false;ctx._frame=ctx._last=ctx._bind=ctx._bound=surface._pixels=null
 }
 trimTextures(ramBudget<512?0:720*1048576)
}
function paintPair(a,b,v){
 rawToneFrame=null
 const request=v.gpuTone&&toneRequests.get(v.render)
 if(request)rawToneFrame={key:request.key,bytes:b}
 const paint=()=>{
  const orig=$('orig')
  if(!device||orig._pixels!==a||orig._hdr!==!!d.hdr||orig.dataset.mode!==outputMode)paintFrame('orig',a,v.w,v.h,!!d.hdr)
  paintFrame('out',b,v.w,v.h,!!d.hdr&&overlay===-1,request?.values)
 }
 try{paint();if(device&&!v.fast)trimTextures()}catch(e){
  if(!device)throw e
  driverError=String(e);device=null;outputMode='fallback';extended=false;paint();describeScreen()
 }
}
function paintFrame(name,pixels,width,height,hdr,tone=null){
 let c=$(name)
 if(c.dataset.mode!==outputMode){
  const n=document.createElement('canvas');n.id=name;n.style.cssText=c.style.cssText;n.dataset.mode=outputMode;c.replaceWith(n);c=n
 }
 if(c.width!==width)c.width=width
 if(c.height!==height)c.height=height
 if(device){
  const ctx=c.getContext('webgpu')
  if(!c._setup){configure(ctx,extended);c._setup=true}
  c._pixels=pixels;c._hdr=hdr
  const ev=hdr?inspectExposure:0
  dispatch(ctx,width,height,pixels,hdr&&(extended||ev!==0),null,ev,gamutWarning&&overlay===-1,tone)
 }else{
  c._pixels=pixels;c._hdr=hdr
  const ctx=c.getContext('2d',{colorSpace:'display-p3'}),dest=new ImageData(width,height,{colorSpace:'display-p3'})
  for(let i=0;i<pixels.length;i+=4){for(let j=0;j<3;j++)dest.data[i+j]=pixels[i+j]/257;dest.data[i+3]=255}
  ctx.putImageData(dest,0,0)
 }
}
function initScreen(){
 dynamicRange.onchange=()=>{send({op:'display'});refreshSurface()}
 setInterval(()=>send({op:'display'}),4000)
 graphicsGate=initGraphics()
}
function updateScope(){
 if(!$('lightPeak'))return
 txt('lightPeak','最高增益  +'+(frameStats?.peakEV||0).toFixed(2)+' EV')
 txt('evLabel',inspectExposure?inspectExposure.toFixed(1)+' EV  ×':'0 EV')
 $('exposureScope').value=inspectExposure
}
function redrawSurface(){
 if(!device)return
 for(const key of ['orig','out','tileB','tileA']){
  const c=$(key)
  if(c._pixels&&(key.length<5||!$('pixel').hidden))paintFrame(key,c._pixels,c.width,c.height,c._hdr,key==='out'&&rawToneFrame?.bytes===c._pixels?toneParams(d):null)
 }
 draw()
}
function showExposure(value){
 inspectExposure=value
 if(overlay!==-1){overlay=-1;showPanel();render()}
 else redrawSurface()
 updateScope()
}
function toggleClip(){
 if(!device)return toast('当前兼容模式不支持剪切警告')
 gamutWarning=!gamutWarning
 $('histInfo').classList.toggle('on',gamutWarning)
 redrawSurface();drawHistogram()
 if(gamutWarning)toast('底图剪切 · 红色为高光，蓝色为暗部')
}
function initMeter(){
 canvas.addEventListener('pointermove',e=>{
  if(!id||drag||painting||!e.target.closest('#photo')||overlay!==-1||!$('out')._pixels){$('readout').hidden=true;return}
  const bounds=img.getBoundingClientRect()
  let x=(e.clientX-bounds.left)/bounds.width,y=(e.clientY-bounds.top)/bounds.height
  const before=peek||(split&&e.clientX-canvas.getBoundingClientRect().left<divider*canvas.clientWidth)
  let c=$(before?'orig':'out')
  if(tileBounds&&!$('pixel').hidden){
   const [X,Y,W,H]=tileBounds
   if(x>X&&y>Y&&x<X+W&&y<Y+H){x=(x-X)/W;y=(y-Y)/H;c=$(before?'tileB':'tileA')}
  }
  if(!c._pixels)return
  let i=(Math.min(c.height-1,Math.floor(y*c.height))*c.width+Math.min(c.width-1,Math.floor(x*c.width)))*4
  const [r,g,b,gm]=c._pixels.subarray(i,i+4),ev=d.hdr?gm/16383.75:0
  const toLinear=n=>n<2651?n/65535/12.92:((n/65535+.055)/1.055)**2.4
  let luminance=(.2289746*toLinear(r)+.6917385*toLinear(g)+.0792869*toLinear(b))*2**ev
  txt('readout','P3   '+[r,g,b].map(n=>(n/655.35).toFixed(1)).join('   ')+' %'+(d.hdr?'    +'+ev.toFixed(2)+' EV    '+(100*luminance).toFixed(1)+'% 参考白':''))
  $('readout').hidden=false
 })
 canvas.onpointerleave=()=>{$('readout').hidden=true}
}
