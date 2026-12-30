// The full-size negative is already resident in orig. The local pass sees
// the first local adjustment before reconstructing the two skin frequencies.
let material=null,materialRequest=null,materialPipes=null,materialError=''
function materialPlan(prime=false){
 if(!device||!$('gpuPreview').checked||room!=='edit'||styleDraft||whole||aiMode||(!prime&&overlay!==-1)||inspectExposure||gamutWarning||
 !active()?.linearRaw||resetView||renderedId!==id||!$('orig')._setup||!$('out')._setup||d.model>=0||
 frameGeometry!==geometryKey(d)||d.palette||d.emulsion||d.curves||d.synthetic||(!d.film&&!d.rollLook&&!d.masks?.length))return
 const spatial=['grain','glow','noise','sharp','clarity','texture','chromaNoise','vignette','palette','emulsion']
 if(spatial.some(k=>d[k]||d.rollLook?.params?.[k]))return
 const layers=(d.masks||[]).filter(m=>!m.disabled)
 if(layers.length>2||layers.some(m=>!['person','face','autoSky','radial','gradient'].includes(m.type)||['mid','high','shadow','clarity','sharp','noise','touches','protect','boost'].some(k=>m[k])))return
 const first=layers.length===2?layers[0]:null,last=layers.at(-1)
 if((first?.skinLow||first?.skinHigh)&&(last?.skinLow||last?.skinHigh))return
 const {ev,warm,tint,high,rawRecovery,compress,strength,fill,hdr,headroom,masks,rating,printFX,...fixed}=d
 const mix=!!fixed.film&&!Object.keys(fixed).some(k=>fixed[k]&&(['sat','contrast','vib','shadow','mid','white','black','haze','fade','green','orange','blue','match','rollLook','shChroma','mdChroma','hiChroma'].includes(k)||k.startsWith('hsl')))
 if(mix){if(d.amount<0||d.amount>100)return;delete fixed.amount}
 const planes=[first,last].map(m=>{
  if(!m)return null
  const {ev,warm,sat,opacity,skinLow,skinHigh,...shape}=m
  return shape
 })
 return {key:JSON.stringify([id,w,h,fixed,planes]),planes,first,last,mix}
}
function freeMaterial(){
 materialRequest=null
 if(!material)return
 material.detail?.tex.destroy();material.detail?.second.destroy();material.detail?.buffer.destroy()
 for(const item of material.resources)item.destroy()
 material=null
}
function requestMaterial(plan=materialPlan(true)){
 if(!plan||material?.key===plan.key||materialRequest?.key===plan.key)return
 const serial=++proofSerialNo
 materialRequest={serial,key:plan.key}
 send({op:'material',serial,id,w,h,d,mix:plan.mix,planes:plan.planes})
}
async function installMaterial(v){
 const serial=v.material,job=materialRequest,resources=[]
 try{
  if(job?.serial!==serial||v.id!==id||!v.file)return
  const gpu=device
  if(materialPipes?.gpu!==gpu){
   const module=gpu.createShaderModule({code:`@vertex fn vs(@builtin(vertex_index) n:u32)->@builtin(position) vec4f{
 let xy=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
 return vec4f(xy[n],0.,1.);
}
struct Params{wb:vec4f,raw:vec4f,first:vec4f,second:vec4f,skin:vec4f,hdr:vec4f,roi:vec4f}
@group(0) @binding(0) var photo:texture_2d<u32>;
@group(0) @binding(1) var cubes0:texture_3d<f32>;
@group(0) @binding(2) var cubes1:texture_3d<f32>;
@group(0) @binding(3) var weights:texture_2d<f32>;
@group(0) @binding(4) var smp:sampler;
@group(0) @binding(5) var<uniform> u:Params;
@group(0) @binding(6) var graded:texture_2d<f32>;
@group(0) @binding(7) var retouched:texture_2d<f32>;
fn weightAt(p:vec2f)->vec2f{
 let uv=u.roi.xy+u.roi.zw*p;
 return textureSampleLevel(weights,smp,uv,0.).xy;
}
const luma=vec3f(.2289746,.6917385,.0792869);
fn local(p:vec3f,z:f32,m:vec4f)->vec3f{
 let b=(p+(p-dot(p,luma))*m.z)*m.x*vec3f(1.+m.y,1.,1.-m.y);
 return clamp(mix(p,b,z*m.w),vec3f(0.),vec3f(1.));
}
@fragment fn grade(@builtin(position) p:vec4f)->@location(0) vec4f{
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
 let coord=(clamp(a.bgr,vec3f(0.),vec3f(1.))*48.+.5)/49.;
 let lut=mix(textureSampleLevel(cubes0,smp,coord,0.).rgb,textureSampleLevel(cubes1,smp,coord,0.).rgb,u.raw.z);
 if(u.skin.w>.5){return vec4f(lut,sourceGain);}
 return vec4f(local(lut,weightAt(p.xy).x,u.first),sourceGain);
}
// Two targets avoid an extra full-frame read on moving sliders.
struct LocalResult { @location(0) pixels:vec4f, @location(1) display:vec4f }
@fragment fn finish(@builtin(position) p:vec4f)->LocalResult{
 let s=textureLoad(graded,vec2i(p.xy),0);
 let z2=weightAt(p.xy);
 let z=select(z2.y,z2.x,u.skin.w>.5);
 var a=s.rgb;
 if(z>.002 && (abs(u.skin.x)+abs(u.skin.y))>0.){
  // Two Gaussian scales. The variance of consecutive blurs adds.
  let inv=vec2f(1.)/vec2f(textureDimensions(graded));
  let uv=p.xy*inv;
  var lo=vec3f(0.);var broad=vec3f(0.);var den=0.;
  for(var j=-5;j<=5;j++){
   for(var i=-5;i<=5;i++){
    let xy=vec2f(f32(i),f32(j))*.54;
    let wt=exp(-.5*dot(xy,xy));let delta=xy*inv*u.skin.z;
    lo+=wt*textureSampleLevel(graded,smp,uv+delta,0.).rgb;
    broad+=wt*textureSampleLevel(graded,smp,uv+delta*2.879,0.).rgb;
    den+=wt;
   }
  }
  lo/=den;let diff=broad/den-lo;
  a=clamp(a+z*select(u.second.w,u.first.w,u.skin.w>.5)*((a-lo)*u.skin.y+diff*exp(-22.369*dot(diff,diff))*u.skin.x),vec3f(0.),vec3f(1.));
 }
 if(u.skin.w>.5){a=local(a,z2.x,u.first);}
 a=local(a,z2.y,u.second);
 let base=vec4f(a,s.a);
 return LocalResult(base,displayTone(base));
}
// Tone-only motion never repeats the LUT, selection, or retouch passes.
@fragment fn tone(@builtin(position) p:vec4f)->@location(0) vec4f{
 return displayTone(textureLoad(retouched,vec2i(p.xy),0));
}
fn displayTone(s:vec4f)->vec4f{
 var a=s.rgb;
 let gain=clamp(s.a*u.hdr.x,0.,4.);
 let y=dot(a,luma);
 a=clamp(a*(1.+u.hdr.z*(1.-y)*(1.-y)*1.7+u.hdr.y*(.105*gain-.215*y*y*y)),vec3f(0.),vec3f(1.));
 let lin=select(pow((a+.055)/1.055,vec3f(2.4)),a/12.92,a<=vec3f(.04045))*exp2(gain*u.hdr.w);
 return vec4f(select(1.055*pow(lin,vec3f(1./2.4))-.055,12.92*lin,lin<=vec3f(.0031308)),1.);
}`})
   const pass=entryPoint=>gpu.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint,targets:Array.from({length:entryPoint==='finish'?2:1},()=>({format:'rgba16float'}))}})
   materialPipes={gpu,pipes:Promise.all([pass('grade'),pass('finish'),pass('tone')])}
  }
  const [[base,local,tone],bytes]=await Promise.all([materialPipes.pipes,readFrame(v.file+'?mat='+serial,1024,v.rows)])
  if(job!==materialRequest||job.key!==materialPlan(true)?.key||gpu!==device)return
  const tex=(size,format,data,components=4)=>{
   const t=gpu.createTexture({size,format,dimension:size.length===3?'3d':'2d',usage:GPUTextureUsage.TEXTURE_BINDING|(data?GPUTextureUsage.COPY_DST:GPUTextureUsage.RENDER_ATTACHMENT)})
   resources.push(t)
   if(data)gpu.queue.writeTexture({texture:t},data,{bytesPerRow:size[0]*2*components,rowsPerImage:size[1]},size)
   return t.createView()
  }
  const original=$('orig').getContext('webgpu')._frame
  const n=49**3*4,a=tex([49,49,49],'rgba16float',bytes.subarray(0,n)),b=tex([49,49,49],'rgba16float',bytes.subarray(n,2*n))
  const z=tex([w,h],'rg16float',bytes.subarray(2*n),2),graded=tex([w,h],'rgba16float'),retouched=tex([w,h],'rgba16float')
  const sampler=gpu.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'mirror-repeat',addressModeV:'mirror-repeat'})
  const buffer=gpu.createBuffer({size:112,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  resources.push(buffer)
  const inputs=[original.createView(),a,b,z,sampler,{buffer},graded,retouched]
  const group=(pipe,bindings)=>gpu.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:bindings.map(binding=>({binding,resource:inputs[binding]}))})
  const passes=[[base,group(base,[0,1,2,3,4,5])],[local,group(local,[3,4,5,6])],[tone,group(tone,[5,7])]]
  const attachDetail=src=>{
   const t=gpu.createTexture({size:[src.width,src.height],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT})
   const t2=gpu.createTexture({size:[src.width,src.height],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT})
   inputs[0]=src.createView();inputs[6]=t.createView();inputs[7]=t2.createView()
   inputs[5]={buffer:gpu.createBuffer({size:112,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})}
   return {tex:t,second:t2,retouched:inputs[7],original:src,gpu,graded:inputs[6],buffer:inputs[5].buffer,passes:[[base,group(base,[0,1,2,3,4,5])],[local,group(local,[3,4,5,6])],[tone,group(tone,[5,7])]]}
  }
  freeMaterial();material={key:job.key,gpu,original,graded,retouched,buffer,passes,resources,attachDetail}
 }catch(e){
  materialError=String(e);for(const t of resources)t.destroy()
 }finally{
  if(materialRequest===job&&job?.serial===serial)materialRequest=null
  if(v.file)send({op:'releaseProof',serial})
 }
}
function precisionPass(tile=false){
 const plan=materialPlan()
 if(!plan)return false
 let g=material
 if(g?.key!==plan.key){requestMaterial(plan);return false}
 if(g.gpu!==device||g.original!==$('orig').getContext('webgpu')._frame){freeMaterial();return false}
 try{
  if(tile){
   if(!$('tileB')._setup||!$('tileA')._setup)return false
   const src=$('tileB').getContext('webgpu')._frame
   if(!src)return false
   if(g.detail?.original!==src){
    g.detail?.tex.destroy();g.detail?.second.destroy();g.detail?.buffer.destroy()
    g.detail=g.attachDetail(src)
   }
   g=g.detail
  }
  const span=tile?Math.min(...outputSize(false)):Math.min(w,h)
  const [rx,ry,rw,rh]=tile?tileBounds:[0,0,1,1]
  const {first,last,mix}=plan,early=!!(first?.skinLow||first?.skinHigh),skin=early?first:last,v=k=>(d[k]||0)*.01,t=v('tint'),x=v('warm'),e=d.ev||0
  const local=m=>[2**((m?.ev||0)/2.2),(m?.warm||0)*.002,(m?.sat||0)*.01,m?(m.opacity??100)*.01:0]
  device.queue.writeBuffer(g.buffer,0,new Float32Array([
   2**(e+x*.48+t*.13),2**(e-t*.33),2**(e-x*.48+t*.09),0,
   .84-.0068*(d.rawRecovery??50),v('high'),mix?v('amount'):0,0,
   ...local(first),...local(last),
   (skin?.skinLow||0)*.01,(skin?.skinHigh||0)*.01,Math.min(60,Math.max(1.3,span*.0038)),early?1:0,
   d.hdr?(d.strength??100)*.01:0,d.hdr?v('compress'):0,d.hdr?v('fill'):0,extended&&d.hdr?1:0,rx,ry,rw/g.original.width,rh/g.original.height]))
  const stamp=JSON.stringify([tile?tileKey:null,rx,ry,rw,rh,e,x,t,d.rawRecovery,d.high,d.amount,early,local(first)])
  const localStamp=JSON.stringify([stamp,local(last),skin?.skinLow,skin?.skinHigh,rx,ry,rw,rh,span])
  const encoder=device.createCommandEncoder()
  const dest=$(tile?'tileA':'out').getContext('webgpu').getCurrentTexture().createView()
  const drawPass=(index,...views)=>{
   const [pipe,group]=g.passes[index]
   const colorAttachments=views.map(view=>({view,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}))
   const rp=encoder.beginRenderPass({colorAttachments})
   rp.setPipeline(pipe);rp.setBindGroup(0,group);rp.draw(3);rp.end()
  }
  if(g.stamp!==stamp)drawPass(0,g.graded)
  if(g.localStamp!==localStamp)drawPass(1,g.retouched,dest)
  else drawPass(2,dest)
  device.queue.submit([encoder.finish()]);g.stamp=stamp;g.localStamp=localStamp;txt('perf','GPU · '+w+' × '+h);return true
 }catch(e){materialError=String(e);freeMaterial();return false}
}
