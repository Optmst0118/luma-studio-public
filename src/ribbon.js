// The emulsion is carried by a ribbon in world space. Texture coordinates travel
// with the film. Curved sections share both edges with the straight runs.
const reelVertex=`#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec4 film;
layout(location=2) in vec2 aux;
layout(location=3) in vec3 surface;
uniform int pass;
out vec3 normal;
out vec4 projected;
uniform vec3 camera;
out vec3 world;
out vec4 coord;
out vec2 marks;
void main(){
 normal=surface;world=point;coord=film;marks=aux;
 vec2 p=point.xy/camera.xy*2.-1.;
 gl_Position=vec4(p.x,-p.y,-point.z/camera.z,1.-point.z/camera.z);
 projected=gl_Position;
 projected.xy+=vec2(.073,-.239)*projected.z;
 if(pass==1)gl_Position=projected;
}`
const reelMaterial=`#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray prints;
uniform float seam;
uniform highp sampler2D lightMap;
uniform highp int pass;
in vec3 normal;
in vec4 projected;
in vec3 world;
in vec4 coord;
in vec2 marks;
out vec4 color;
void main(){
 vec3 n=normalize(normal);
 n=faceforward(n,vec3(0.,0.,-1.),n);
 float v=coord.y,u=gl_FrontFacing?coord.x:1.-coord.x,edge=min(v,1.-v);
 float pitch=marks.x;
 vec2 hole=abs(vec2(fract(pitch)-.5,(edge-.058)*10.));
 float cut=length(max(hole-vec2(.165,.172),0.))-.081;
 float foot=max(.002,fwidth(cut)*.62);
 float coverage=smoothstep(-foot,foot,cut);
 if(coverage<.01)discard;
 if(pass==1){color=vec4(0.);return;}
 float rim=1.-smoothstep(.0,.051,cut);
 float rim2=.72*(1.-smoothstep(.0,.021,edge));
 float key=max(0.,dot(n,normalize(vec3(-.41,-.66,.86))));
 float gleam=pow(max(0.,dot(n,normalize(vec3(.48,-.23,.84)))),26.);
 float sheen=pow(max(0.,dot(n,normalize(vec3(-.34,.27,.87)))),18.);
 float fresnel=pow(1.-abs(n.z),2.);
 float tooth=smoothstep(.78,.81,fract(pitch*.25))*(1.-smoothstep(.107,.12,edge))*smoothstep(.092,.104,edge);
 float noise=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453);
 vec3 base=mix(vec3(.054,.048,.046),vec3(.195,.161,.124),.48+v*.23);
 base+=vec3(.25,.189,.11)*(tooth+rim*.40+rim2*.85)+.017*noise;
 float wet=0.;
 if(coord.z>-.5&&edge>.133&&u>.022&&u<.978){
  vec2 uv=vec2((u-.022)/.956,(v-.133)/.734);
  vec2 aa=max(fwidth(uv)*1.12,vec2(.002));
  wet=smoothstep(0.,aa.x,min(uv.x,1.-uv.x))*smoothstep(0.,aa.y,min(uv.y,1.-uv.y));
  base=mix(base,texture(prints,vec3(clamp(uv,.002,.998),floor(coord.z+.5))).rgb,wet);
 }else if(coord.z< -1.5&&edge>.133&&u>.022&&u<.978){
  base=vec3(.114,.103,.096)+.065*vec3(1.,.84,.7)*smoothstep(0.,1.,v);
 }
 base+=rim2*vec3(.47,.39,.33)+rim*.23;
 // A light above and left of the viewer casts the folded leading
 // edge onto the continuous strip underneath it.
 float lit=1.;
 if(pass==2){
  vec3 q=projected.xyz/projected.w*.5+.5;
  float occlusion=0.;
  float depth=texture(lightMap,q.xy).x;
  float penumbra=mix(1.3,14.,smoothstep(.0,.26,q.z-depth))/1536.;
  float bias=.002+.003*(1.-abs(n.z));
  if(q.z-depth>bias*.6){
   for(int i=0;i<16;i++){
    float a=float(i)*2.399963;
    vec2 shift=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/16.)*penumbra;
    float shadow=texture(lightMap,q.xy+shift).x;
    occlusion+=smoothstep(bias,bias+.011,q.z-shadow);
   }
   lit-=.57*occlusion/16.;
  }
 }
 float recess=clamp(-marks.y,0.,1.);
 float hover=max(marks.y,0.);
 float l=mix(.53+.81*key,.67+.48*key,wet)+hover*.09;
 vec3 ink=base*l*lit+vec3(1.,.91,.73)*(.45*gleam+.29*sheen+.43*fresnel)*(1.-wet*.76);
 ink*=mix(1.,.23,recess);
 ink+=vec3(.76,.67,.53)*rim2*(.22+.12*gleam);
 if(seam>=0.){
  float tape=abs(coord.w-seam+(v-.5)*.064);
  ink=mix(ink,vec3(.96,.81,.56),.48*(1.-smoothstep(.048,.064,tape)));
 }
 color=vec4(ink*coverage,coverage);
}`
const ribbonPools=new Map()
function ribbonSurface(name){
 let r=ribbonPools.get(name)
 if(r?.gl.isContextLost())return
 if(!r){
  try{r=new RibbonSurface(name==='focus');ribbonPools.set(name,r)}catch(e){console.warn('Film surface',e);return}
 }
 return r
}
class RibbonSurface{
 constructor(shadows){
  const c=this.canvas=document.createElement('canvas')
  c.className='ribbonGL';c.setAttribute('aria-hidden','true')
  const g=this.gl=c.getContext('webgl2',{alpha:true,antialias:true,depth:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
  if(!g)throw Error('WebGL 2')
  const p=this.program=g.createProgram()
  for(const [type,src] of [[g.VERTEX_SHADER,reelVertex],[g.FRAGMENT_SHADER,reelMaterial]]){
   const shader=g.createShader(type);g.shaderSource(shader,src);g.compileShader(shader)
   if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader))
   g.attachShader(p,shader);g.deleteShader(shader)
  }
  g.linkProgram(p)
  if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p))
  g.useProgram(p);g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL)
  g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA)
  this.camera=g.getUniformLocation(p,'camera');this.seam=g.getUniformLocation(p,'seam')
  this.pass=g.getUniformLocation(p,'pass')
  g.uniform1i(g.getUniformLocation(p,'lightMap'),1)
  if(shadows){
   this.light=g.createTexture();this.fbo=g.createFramebuffer()
   g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,this.light)
   g.texStorage2D(g.TEXTURE_2D,1,g.DEPTH_COMPONENT24,1536,1536)
   for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.NEAREST],[g.TEXTURE_MAG_FILTER,g.NEAREST],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v)
   g.bindFramebuffer(g.FRAMEBUFFER,this.fbo);g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,this.light,0)
   g.drawBuffers([g.NONE]);g.readBuffer(g.NONE)
   if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)this.fbo=null
   g.bindFramebuffer(g.FRAMEBUFFER,null);g.activeTexture(g.TEXTURE0)
  }
  g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer())
  for(const [i,size,offset] of [[0,3,0],[1,4,12],[2,2,28],[3,3,36]]){
   g.enableVertexAttribArray(i);g.vertexAttribPointer(i,size,g.FLOAT,false,48,offset)
  }
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer())
  this.grid=9
  this.data=new Float32Array(12*16384);this.idx=new Uint32Array(98304)
  this.cache=new Map();this.clock=0
  this.stage=document.createElement('canvas');this.stage.width=300;this.stage.height=200
  this.ctx=this.stage.getContext('2d',{alpha:false});this.ctx.imageSmoothingQuality='high'
  g.bindTexture(g.TEXTURE_2D_ARRAY,g.createTexture())
  g.texStorage3D(g.TEXTURE_2D_ARRAY,1,g.RGBA8,300,200,144)
  for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D_ARRAY,k,v)
  c.addEventListener('webglcontextlost',e=>{e.preventDefault();this.recover?.()})
  c.addEventListener('webglcontextrestored',()=>{for(const [k,v] of ribbonPools)if(v===this)ribbonPools.delete(k)})
 }
 layer(src,label,ratio=1.5){
  if(!usable(src))return -2
  const key=(src.currentSrc||src.src||'')+'|'+label+'|'+Math.round(10*ratio)
  const cached=this.cache.get(key)
  if(cached){cached.used=this.clock;return cached.slot}
  let slot=this.cache.size
  if(slot===144){
   let oldest=this.clock,drop
   for(const [k,v] of this.cache)if(v.used<oldest){oldest=v.used;drop=k;slot=v.slot}
   if(drop==null)return -2
   this.cache.delete(drop)
  }
  const ctx=this.ctx,g=this.gl
  ctx.fillStyle='#171410';ctx.fillRect(0,0,300,200)
  const w=src.naturalWidth||src.width,h=src.naturalHeight||src.height,k=Math.max(ratio/w,1/h)
  const iw=ratio/k,ih=1/k
  ctx.drawImage(src,(w-iw)/2,(h-ih)/2,iw,ih,0,0,300,200)
  if(label){
   ctx.font='500 16px Consolas';ctx.textAlign='right'
   ctx.fillStyle='#171513b5';ctx.fillRect(282-ctx.measureText(label).width,167,ctx.measureText(label).width+14,24)
   ctx.fillStyle='#ffe2ad';ctx.fillText(label,289,184)
  }
  g.texSubImage3D(g.TEXTURE_2D_ARRAY,0,0,0,slot,300,200,1,g.RGBA,g.UNSIGNED_BYTE,this.stage)
  this.cache.set(key,{slot,used:this.clock});return slot
 }
 start(w,h,seam=-1){
  const c=this.canvas,g=this.gl,k=Math.min(2.4,Math.max(1.5,devicePixelRatio*1.22),4608/Math.max(w,h),Math.sqrt(8500000/(w*h)))
  this.W=w;this.H=h;this.lens=Math.max(840,w*1.25,h*1.25)
  const W=Math.max(1,Math.round(w*k)),H=Math.max(1,Math.round(h*k))
  if(c.width!==W||c.height!==H){
   c.width=W;c.height=H;c.style.width=w+'px';c.style.height=h+'px';g.viewport(0,0,W,H)
  }
  g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT)
  g.uniform3f(this.camera,w,h,this.lens);g.uniform1f(this.seam,seam)
  this.clock++;this.used=this.tri=0;this.picks=[]
 }
 // Make both edge vertices for every cross-section from a single analytic
 // centre line and a twisted width vector. Curves share boundary values.
 run(n,fn,slot,tag,pick,advance=1){
  const stride=this.grid+1,base=this.used/12
  if(this.used+12*stride*(n+1)>this.data.length){
   const buf=new Float32Array(Math.max(this.data.length*2,this.used+12*stride*(n+1)));buf.set(this.data);this.data=buf
  }
  if(this.tri+6*n*this.grid>this.idx.length){
   const buf=new Uint32Array(Math.max(this.idx.length*2,this.tri+6*n*this.grid));buf.set(this.idx);this.idx=buf
  }
  const d=this.data,idx=this.idx
  for(let i=0;i<=n;i++){
   const t=i/n,[x,y,z,dx,dy,dz,bow,pitch,light]=fn(t)
   for(let j=0;j<=this.grid;j++){
    const v=j/this.grid,a=v-.5
    let at=this.used
    d[at++]=x+a*dx;d[at++]=y+a*dy;d[at++]=z+a*dz+bow*(1-4*a*a)
    d[at++]=t;d[at++]=v;d[at++]=slot;d[at++]=tag+t*advance
    d[at++]=pitch;d[at++]=light;at+=3;this.used=at
    if(i&&j){
     const q=at/12-1,m=q-stride
     idx[this.tri++]=m-1;idx[this.tri++]=m;idx[this.tri++]=q
     idx[this.tri++]=m-1;idx[this.tri++]=q;idx[this.tri++]=q-1
    }
   }
  }
  // Parametric tangents give soft specular reflections at every tessellation level.
  for(let i=0;i<=n;i++)for(let j=0;j<=this.grid;j++){
   const k=(base+i*stride+j)*12
   const l=i?k-stride*12:k,r=i<n?k+stride*12:k
   const u=j?k-12:k,v=j<this.grid?k+12:k
   const ax=d[r]-d[l],ay=d[r+1]-d[l+1],az=d[r+2]-d[l+2]
   const bx=d[v]-d[u],by=d[v+1]-d[u+1],bz=d[v+2]-d[u+2]
   const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx
   const norm=1/(Math.sqrt(x*x+y*y+z*z)||1)
   d[k+9]=x*norm;d[k+10]=y*norm;d[k+11]=z*norm
  }
  if(pick!=null)this.picks.push({base,n,pick})
 }
 flush(){
  const g=this.gl
  if(!this.tri)return
  g.bufferData(g.ARRAY_BUFFER,this.data.subarray(0,this.used),g.DYNAMIC_DRAW)
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,this.idx.subarray(0,this.tri),g.DYNAMIC_DRAW)
  if(this.fbo){
   g.uniform1i(this.pass,1)
   g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,null)
   g.bindFramebuffer(g.FRAMEBUFFER,this.fbo)
   g.viewport(0,0,1536,1536)
   g.clear(g.DEPTH_BUFFER_BIT);g.drawElements(g.TRIANGLES,this.tri,g.UNSIGNED_INT,0)
   g.bindFramebuffer(g.FRAMEBUFFER,null)
   g.bindTexture(g.TEXTURE_2D,this.light);g.activeTexture(g.TEXTURE0)
   g.viewport(0,0,this.canvas.width,this.canvas.height);g.uniform1i(this.pass,2)
  }
  g.drawElements(g.TRIANGLES,this.tri,g.UNSIGNED_INT,0)
 }
 hit(x,y){
  const d=this.data,stride=this.grid+1,ox=this.W/2,oy=this.H/2
  let best=-Infinity,hit
  const point=i=>{
   const k=i*12,z=d[k+2],f=1/(1-z/this.lens)
   return [ox+(d[k]-ox)*f-x,oy+(d[k+1]-oy)*f-y,z]
  }
  for(const {base,n,pick} of this.picks||[]){
   for(let i=0;i<n;i++){
    const k=base+i*stride
    const a=point(k),b=point(k+stride)
    if(Math.min(a[0],b[0])>42||Math.max(a[0],b[0])< -42)continue
    const c=point(k+stride+this.grid),e=point(k+this.grid)
    const s=[a[0]*b[1]-b[0]*a[1],b[0]*c[1]-c[0]*b[1],c[0]*e[1]-e[0]*c[1],e[0]*a[1]-a[0]*e[1]]
    const z=a[2]+b[2]+c[2]+e[2]
    if(z>best&&Math.abs(s[0]+s[1]+s[2]+s[3])>.001&&(Math.min(...s)>=0||Math.max(...s)<=0)){best=z;hit=pick}
   }
  }
  return hit
 }
}
// Match the room curve in real time. Solve x(u) before reading y(u).
function timingCurve(x1,y1,x2,y2){
 const table=new Float32Array(513)
 const cubic=(t,b,c)=>3*t*(1-t)*((1-t)*b+t*c)+t*t*t
 for(let i=1;i<512;i++){
  let a=0,b=1
  for(let n=0;n<16;n++){const m=(a+b)/2;if(cubic(m,x1,x2)<i/512)a=m;else b=m}
  table[i]=cubic((a+b)/2,y1,y2)
 }
 table[512]=1
 return t=>{const x=cap(t)*512,i=Math.min(511,Math.floor(x));return table[i]+(table[i+1]-table[i])*(x-i)}
} 
const rollBezier=timingCurve(.32,.055,.18,1),followBezier=timingCurve(.2,.76,.22,1)
function ribbonEase(t){return rollBezier(t)}
function spatialRamp(t){t=cap(t);return t*t*(3-2*t)}

function attachRibbon(c){
 const surface=ribbonSurface('focus')
 if(!surface)return
 const {well,node}=c,view=surface.canvas
 c.mesh=surface;view.className='ribbonGL focusFilm'
 node.append(view);node.classList.add('spatial')
 c.pointer={x:0,y:0,depth:0,target:0,px:0,py:0}
 c.opening=true;c.progress=0
 surface.recover=()=>{c.mesh=null;node.classList.remove('spatial');view.remove()}
 const pointer=e=>{
  const b=getBox(well)
  return [e.clientX-b.left,e.clientY-b.top]
 }
 well.onpointermove=e=>{
  if(!c.mesh||c.closing||albumLanding?.coil===c)return
  const [x,y]=pointer(e),p=c.pointer
  p.px=x;p.py=y;p.target=reduced()?0:1
  const b=surface.hit(x,y)
  anticipateFrame(b,c)
  if(c.wheel&&Math.hypot(x-c.wheel.x,y-c.wheel.y)>12)c.wheel=null
  c.hot=b?.dataset.n;well.style.cursor=b?'pointer':''
  well.title=b?.title||''
  drawRibbon(c)
 }
 well.onpointerleave=()=>{anticipateFrame(null);c.pointer.target=0;c.hot=null;drawRibbon(c)}
 well.addEventListener('click',e=>{
  if(!c.mesh||c.closing||!e.detail||e.target.closest('.coilReel'))return
  const b=surface.hit(...pointer(e))
  if(b){e.preventDefault();e.stopPropagation();b.click()}
 },true)
 well.addEventListener('focusin',()=>drawRibbon(c))
}
function drawRibbon(c){
 if(!c?.mesh||c.tick||!c.node.isConnected||c.stopped)return
 c.tick=requestAnimationFrame(t=>{
  c.tick=0
  if(!c.mesh||c.stopped||!c.node.isConnected||c.mesh.canvas.parentNode!==c.node)return
  try{paintRibbon(c,t)}catch(e){console.warn(e);c.mesh?.recover?.();if(c.foldDone)c.foldDone();else if(c.closing)closeCoil(true)}
 })
}
function paintRibbon(c,t){
 const {mesh:g,well,track,step,cols,height:h,pitch,lines,topInset,rows,pointer:p}=c
 const W=well.clientWidth,H=well.clientHeight
 if(!W||!H||!cols){if(c.foldDone)c.foldDone();return}
 const left=getBox(track).x-getBox(well).x,scroll=well.scrollTop,L=cols
 const first=Math.max(0,Math.floor((scroll-topInset)/pitch)-1)
 const last=Math.min(lines,Math.ceil((scroll+H*1.76-topInset)/pitch)+1)
 const low=first*L,high=Math.min(last*L,c.r.count||1)
 const dt=Math.min(64,t-(c.lastTime||t-17));c.lastTime=t
 if(c.goal!==c.shift&&!c.closing){
  if(!c.reelTween||c.reelTween.end!==c.goal)c.reelTween={from:c.shift,end:c.goal,start:t-Math.min(dt,12)}
  const m=c.reelTween,u=reduced()?1:cap((t-m.start)/(265*motionFactor()))
  c.shift=u===1?m.end:m.from+(m.end-m.from)*rollBezier(u)
  if(u===1)c.reelTween=null
  fillCoil(c)
 }
 const lerp=followBezier(dt/(286*motionFactor()))
 if(!p.depth){p.x=p.px;p.y=p.py}
 p.x+=(p.px-p.x)*lerp;p.y+=(p.py-p.y)*lerp;p.depth+=(p.target-p.depth)*lerp
 if(c.opening){
  c.elapsed=(c.elapsed||0)+dt
  c.progress=reduced()?1:ribbonEase((c.elapsed-(c.rail?0:415)*motionFactor())/(Math.min(1360,640+112*(last-first))*motionFactor()))
  if(c.progress>=1)c.opening=false
 }
 if(c.closing){
  c.remaining=(c.remaining||0)+dt
  c.progress=Math.max(0,c.fromProgress*(1-ribbonEase(c.remaining/(590*motionFactor()))))
  if(!c.progress){
   g.start(W,H)
   if(c.foldDone)c.foldDone();else closeCoil(false,true)
   return
  }
 }
 const pull=(high-low)*(1-c.progress),wound=pull+c.shift
 if(c.core){
  c.core.style.top=Math.max(topInset,scroll+12)+'px'
  c.core.style.setProperty('--spin',(-wound*12)+'px')
  const band=c.core.querySelector('.wrapper')
  if(band)band.style.backgroundPositionX=100*(.5+.5*Math.cos(wound*.76))+'%'
 }
 const cursor=Math.min(1,p.depth),opening=c.progress<1
 viewSize()
 function viewSize(){
  const view=g.canvas
  view.style.top=well.offsetTop+'px';view.style.left=well.offsetLeft+'px'
  g.start(W,H)
 }
 // The spool and the throat of each turn are on different depth planes.
 // Wind the material on a tilted half-cylinder. Transport its vertical
 // axis unchanged so that the back face can carry an upright print.
 const R=pitch*.5,D=h*.88,rad=Math.hypot(R,D)
 const reach=Math.min(cols*.44,rad*Math.PI/(2*step)*.77)
 const alpha=Math.atan2(R,D)
 const pointOnFilm=u=>{
  const row=Math.min(lines-1,Math.floor(u/L)),s=u-row*L,dir=row%2?-1:1
  const exit=row<lines-1&&s>=cols-reach,enter=row>0&&s<reach
  let x,y,z,dx=0,dy,dz,bow=0,lum=0,depth
  if(exit||enter){
   const lane=enter?row-1:row,hand=enter?-dir:dir
   const hinge=left+step*(hand>0?cols-reach:reach)
   const along=1-Math.abs(enter?s:s-cols)/reach
   const roll=along*(.77+.23*along)
   const angle=Math.PI*.5*(enter?2-roll:roll)
   const co=Math.cos(angle),si=Math.sin(angle)
   const f=(1-co)*.5
   x=hinge+hand*rad*si
   y=topInset+pitch*lane+h/2-scroll+R*(1-co)
   z=D*co
   dy=h*Math.cos(alpha);dz=h*Math.sin(alpha)
   depth=lane+f
   lum=.18*co-.52*si*si
  }else{
   const a=row===0?0:reach,b=row===lines-1?cols:cols-reach
   const f=cap((s-a)/(b-a)),theta=Math.PI*f,fall=Math.sin(theta)**2
   const endA=row===0?0:-D,endB=row===lines-1?0:D
   const k=(1-Math.cos(theta))*.5
   x=left+(row%2?cols-s:s)*step
   y=topInset+pitch*row+h/2-scroll
   // The leader stays flat for inspection until the last frame begins to curl.
   const leader=row===0?spatialRamp((f-.72)/.28):k
   z=endA+(endB-endA)*leader+h*(row===0?.016:.68)*fall
   const lean=alpha*((row===0?0:1)*(1-k)+(row===lines-1?0:1)*k)
   const twist=row===0?(lines>1?alpha*leader:0):lean*(1-fall)-.21*fall*Math.sin(theta*2+.6)
   dy=h*Math.cos(twist);dz=h*Math.sin(twist)
   bow=(row===0?.005:.065)*h*fall
   depth=row
  }
  // One oblique wave crosses all runs, not an independent wiggle on
  // each frame. Perspective compresses each new fold towards the back.
  const X=(x-left)/(cols*step)
  const wave=Math.sin((X-.17)*Math.PI*1.72-.88)
  const start=spatialRamp(u/Math.min(2.6,cols))
  const waveSize=.021+.53*spatialRamp((u/cols-.8)/.44)
  y+=h*waveSize*wave*start
  const distance=depth-scroll/pitch
  const far=lines>1?Math.max(0,distance):0
  const fade=1-Math.exp(-.6*far)
  const lens=g.lens
  const scale=1-.43*fade
  // Compose the scene around an optical centre above the stack. The
  // depth change and the oblique axis are real world-space coordinates.
  const Z=lens*(1-1/scale)+z
  const top=topInset+h/2
  y+=(H/2-top)*(1-1/scale)
  x+=h*fade*.59
  z=Z
  dx=dz*(x-W/2)/(-lens)*.47
  lum=Math.min(.16,lum*.32)-.99*(1-Math.exp(-.73*far))
  if(cursor>.001){
   const X=(x-W/2-(p.x-W/2)*(1-z/lens))/step
   const Y=(y-H/2-(p.y-H/2)*(1-z/lens))/h
   const fall=Math.exp(-.34*X*X-.56*Y*Y)*cursor*(.17+.83*spatialRamp((u/cols-.72)/.5))
   const ax=(p.x/W-.5)*.8,ay=(p.y/H-.5)*.65
   z+=fall*h*(.53+ax*X+ay*Y)
   dz-=fall*dy*(.44*Y+ay)
   y-=fall*9;x+=fall*ax*16;lum+=fall*1.32
  }
  const tip=opening?cap(1-(high-pull-u)/1.62):0
  z+=h*.46*tip*tip;dz+=h*.3*tip;bow+=h*.11*tip
  return [x,y,z,dx,dy,dz,bow,u*9,lum]
 }
 const begin=Math.floor(low+c.shift),end=Math.ceil(high+c.shift)
 for(let tag=begin;tag<end;tag++){
  const pathS=tag-wound
  if(pathS+1<=low)continue
  const row=Math.floor(tag/L),j=tag%L
  const b=tag>=0&&tag<c.r.count?rows.get(row)?.children[j]:null,im=b?.firstElementChild
  const slot=!b?-1:g.layer(im,String(tag+1).padStart(3,'0'),step*.956/(h*.734))
  const hot=b&&(b===document.activeElement||c.hot===b.dataset.n)
  g.run(opening||pathS%L>=cols-2||pathS%L<2?48:26,a=>{
   const args=pointOnFilm(cap(pathS+a,low,high))
   args[7]=(tag+a)*9
   if(hot)args[8]=Math.max(.35,args[8]+.35)
   return args
  },slot,tag,b)
 }
 g.flush()
 if(c.wheel&&p.target){
  const b=g.hit(p.px,p.py)
  if(c.hot!==b?.dataset.n){c.hot=b?.dataset.n;well.title=b?.title||'';drawRibbon(c)}
 }
 if(c.shift!==c.goal||opening||c.closing||Math.abs(p.depth-p.target)>.002||p.target&&(Math.abs(p.x-p.px)+Math.abs(p.y-p.py)>.1))drawRibbon(c)
}

// Horizontal shelf projection. One context, one depth buffer across the visible rolls.
let lanesRAF=0,lanesUntil=0,lanesMouse=null,lanesStart=0
function requestLanes(ms=0){
 if(shelfMode!=='lanes')return
 lanesUntil=Math.max(lanesUntil,performance.now()+ms)
 if(!lanesRAF)lanesRAF=requestAnimationFrame(paintLanes)
}
function initLaneMesh(){
 const list=$('albumList')
 list.addEventListener('scroll',()=>requestLanes(),{passive:true,capture:true})
 list.addEventListener('load',()=>requestLanes(),true)
 list.addEventListener('pointermove',e=>{
  if(shelfMode!=='lanes'||reduced())return
  const lane=e.target.closest('.lane')
  if(lane||lanesMouse){lanesMouse=lane?{x:e.clientX,y:e.clientY,lane}:null;requestLanes(260)}
 },{passive:true})
 list.addEventListener('pointerleave',()=>{lanesMouse=null;requestLanes(390)})
 new ResizeObserver(()=>requestLanes(300)).observe(list)
}
function paintLanes(t){
 lanesRAF=0
 const list=$('albumList'),page=$('albumPage')
 if(coil||!overview||shelfMode!=='lanes'||!list.clientWidth)return
 const g=ribbonSurface('lanes')
 if(!g)return
 const v=g.canvas,b=getBox(list),w=list.clientWidth,h=list.clientHeight
 if(v.parentNode!==page){page.append(v);v.className='ribbonGL shelfFilm'}
 g.recover=()=>{list.classList.remove('meshLanes');v.remove()}
 try{
  const area=getBox(page)
  v.style.left=b.x-area.x+'px';v.style.top=b.y-area.y+'px'
  g.start(w,h)
  const open=reduced()?1:ribbonEase((t-lanesStart)/(570*motionFactor()))
  for(const lane of list.querySelectorAll('.lane')){
   if(!lane._visible||!lane.clientHeight)continue
   const box=getBox(lane)
   if(box.bottom<=b.top||box.top>=b.bottom)continue
   const x0=box.x-b.x;yLane()
   function yLane(){
    const y=box.y-b.y+box.height*.5,H=box.height*.88,over=lanesMouse?.lane===lane
    const px=over?lanesMouse.x-box.left:lane._px||0
    const previous=lane._lift||0
    if(lane._over!==over){lane._over=over;lane._liftAt=t;lane._liftFrom=previous}
    const u=reduced()?1:followBezier((t-lane._liftAt)/(235*motionFactor()))
    lane._lift=lane._liftFrom+(Number(over)-lane._liftFrom)*u
    lane._px=px
    const run=laneStep,mid=x0+box.width*.5
    for(const n of lane.firstElementChild.children){
     const idx=+n.dataset.frame,left=idx*run-lane.scrollLeft
     if(left+run<=0||left>=box.width*open)continue
     const slot=g.layer(n.firstElementChild,String(idx+1).padStart(3,'0'),run*.956/(H*.734))
     g.run(18,a=>{
      const x=cap(left+a*run,0,box.width*open)
      const u=x/box.width,theta=(idx+a)*1.24,hover=Math.exp(-((x-px)**2)/(run*run*1.43))*lane._lift
      const lift=.36*Math.sin(theta)+hover*.53
      const Z=H*lift*Math.sin(Math.PI*u)
      const z=H*(.34*Math.cos(theta)+hover*.31)
      // Compensate perspective at the outside edges to avoid clipping neighbours.
      const k=1-.33*Z/g.lens
      return [mid+(x-box.width*.5)*k-(mid-w/2)*Z/g.lens,h/2+(y-h/2)*k-H*(.052*hover+.033*Math.sin(theta*1.14)),Z,-z*(x+x0-w/2)/g.lens,H*k-z*(y-h/2)/g.lens,z,4,(idx+a)*10,hover]
     },slot,idx,n)
    }
   }
  }
  g.flush();list.classList.add('meshLanes')
  if(t<lanesUntil||open<1)requestLanes()
 }catch(e){console.warn(e);g.recover()}
}
// At contact the two free ends share the same position, tangent, perforation
// phase and speed. Their material then winds through the same gate.
function spliceSurface(g){
 if(reduced())return
 const r=ribbonSurface('splice')
 if(!r)return
 g.web=r;g.webTime=performance.now();g.strips=new WeakMap()
 const v=r.canvas
 v.className='ribbonGL joinedFilm';document.body.append(v)
 g.strip.classList.add('weaving');g.strip.addEventListener('load',()=>loomFrame(g),true)
 r.recover=()=>{g.strip.classList.remove('weaving');g.tail?.classList.remove('weaving');v.remove();g.web=null}
}
function loomFrame(g){
 if(g.web&&!g.loom)g.loom=requestAnimationFrame(t=>{
  g.loom=0
  if(!g.web)return
  try{paintSplice(g,t)}catch(e){console.warn(e);g.web?.recover?.();if(g.done)g.done()}
 })
}
function releaseLoom(g){
 if(!g.web)return
 cancelAnimationFrame(g.loom);g.loom=0;g.web.canvas.remove();g.web.recover=null
 g.strip.classList.remove('weaving');g.tail?.classList.remove('weaving');g.web=null
}
function joinMaterials(g,node,width,tag){
 const film=node.firstChild,parts=film.children,count=parts.length
 const pack=Math.max(1,Math.ceil(count/32)),images=[]
 for(let i=0;i<count;i+=pack){
  const n=Math.min(count-i,pack),w=width*n/count
  const group=[]
  for(let j=0;j<n;j++)group.push(parts[i+j].querySelector('img'))
  let src=group[0]
  if(n>1){
   const key=group.map(x=>usable(x)?x.src:'').join('|')
   let stamp=g.strips.get(parts[i])
   if(!stamp||stamp.key!==key){
    const c=document.createElement('canvas');c.width=300;c.height=200
    const ctx=c.getContext('2d');ctx.fillStyle='#372f28';ctx.fillRect(0,0,300,200)
    group.forEach((im,k)=>{if(usable(im))ctx.drawImage(im,k*300/n,0,300/n,200)})
    c.src=tag+key;stamp={key,c};g.strips.set(parts[i],stamp)
   }
   src=stamp.c
  }
  images.push({w,slot:g.web.layer(src,'',n>1?1.5:Math.max(.45,w/41))})
 }
 return images
}
function paintSplice(g,t){
 const r=g.web,tail=g.tail,near=!!tail
 const dt=Math.max(1,Math.min(43,t-g.webTime));g.webTime=t
 const factor=motionFactor(),close=g.start?ribbonEase((t-g.start)/(255*factor)):0
 const pull=g.drawIn?ribbonEase((t-g.drawIn)/(545*factor)):0
 const reach=near?g.joinWidth:0,x0=near?g.joinX:g.ex,y0=near?g.joinY+28:g.ey+32
 if(!Number.isFinite(x0+y0))return
 const k=followBezier(dt/((near?198:99)*factor)),before=g.origin
 const endX=near?x0+reach+15*(1-close):x0,endY=y0
 g.mx=(g.mx??before.x)*(1-k)+endX*k;g.my=(g.my??before.y+32)*(1-k)+endY*k
 const gap=(g.mx-x0-reach)*(1-close),delta=(g.my-y0)*(1-close)
 const left=Math.min(x0,x0+reach+gap)-52,top=Math.min(y0,y0+delta)-95
 const width=Math.max(x0+reach,x0+reach+gap+g.width)-left+54,height=Math.abs(delta)+190
 r.canvas.style.left=left+'px';r.canvas.style.top=top+'px'
 const A=x0-left,B=y0-top,span=reach+g.width
 const travel=span*pull
 r.start(width,height,close>=.95?reach/100:-1)
 let pos=0
 const draw=(node,len,added)=>{
  for(const {w,slot} of joinMaterials(g,node,len,added?'add':'roll')){
   const offset=pos
   pos+=w
   if(pos<travel)continue
   r.run(Math.max(3,Math.ceil(w/5)),a=>{
    const distance=Math.max(0,offset+a*w-travel)
    const s=distance/Math.max(1,span),x=A+distance+(added?gap:0)
    const wave=Math.sin(distance/94),lift=Math.sin(s*Math.PI),flare=added?1-close:0
    const pulse=Math.exp(-(((offset+a*w-reach)/86)**2))*Math.sin(Math.PI*close)
    const z=(wave*18+lift*16+flare*10+12*pulse)*Math.min(1,distance/44)
    const y=B+(added?delta:0)+lift*7+wave*3+flare*(a*w+offset-reach)/g.width*9
    return [x,y,z,0,57,Math.sin(distance/98)*11+flare*8,2,distance/10+travel/10,.6*pulse]
   },slot,offset/100,null,w/100)
  }
 }
 if(near)draw(tail,reach,false)
 draw(g.strip,g.width,true);r.flush()
 if(pull===1){const done=g.done;releaseLoom(g);done?.();return}
 if(g.drawIn||g.start&&close<1||Math.abs(endX-g.mx)+Math.abs(endY-g.my)>.25||near&&!g.start&&t-g.dockedAt<480)loomFrame(g)
}

