// One colour-managed image for the film viewer, paper and transition surfaces.
// The adjustment canvas and detail tiles continue to use their native 16-bit data.
let refreshProof=false,flight=null,journey=0,presenting=0
const travelEase='cubic-bezier(.2,.76,.22,1)'
function proofSource(){
 if(!sampleBuffer)return null
 if(sampleBuffer.surface)return sampleBuffer.surface
 return sampleBuffer.surface=p3Surface(sampleBuffer)
}
function p3Surface({bytes,W,H}){
 const c=document.createElement('canvas')
 c.width=W;c.height=H
 const data=new ImageData(W,H,{colorSpace:'display-p3'}),dst=data.data
 for(let i=0;i<bytes.length;i+=4){
  dst[i]=bytes[i]/257;dst[i+1]=bytes[i+1]/257;dst[i+2]=bytes[i+2]/257;dst[i+3]=255
 }
 c.getContext('2d',{colorSpace:'display-p3'}).putImageData(data,0,0)
 return c
}
function refreshPrintSource(){
 if(!sampleBuffer||sampleBuffer.id!==id||!refreshProof||!sheetVisible())return
 if(pageSource&&printSource===id)fadePaper()
 if(printSource!==id){loadNote(id);printSource=id;reelSource=null;$('customTitle').value=''}
 pageSource=proofSource();refreshProof=false;layoutPage()
 if(printMode)summary()
 resumeTravel()
}
// A single compositor layer carries the in-focus image until the next real
// surface has presented. Never start a transition by clearing the photo.
const route=['roll','edit','print','output']
const routeCurve='cubic-bezier(.32,.055,.18,1)'
const centerCurve='cubic-bezier(.23,.075,.17,1)'
const photosInMemory=new Map()
let sideRAF=0,hoverLock=0,swipeAmount=0,swipeLast=0,stepDirection=0
const preheated=[]
function adjacent(rows,index,side){
 if(index<0||rows.length<2)return
 return $('wrapFrames').checked&&rows.length>1?rows[(index+side+rows.length)%rows.length]:rows[index+side]
}
const sheetVisible=()=>$('paperDialog').open&&(room==='print'||printMode)
const viewHost=()=>room==='roll'?document.querySelector('.lightTable'):sheetVisible()?document.querySelector('.proofArea'):canvas
const aspect=s=>(s?.naturalWidth||s?.width)/(s?.naturalHeight||s?.height)
const centerX=r=>r.x+r.width/2,centerY=r=>r.y+r.height/2
const rectAt=(x,y,width,height)=>({x:x-width/2,y:y-height/2,width,height})
const getBox=node=>node?.getBoundingClientRect()
const usable=s=>!!(s&&(s instanceof HTMLImageElement?s.complete&&s.naturalWidth:s.width)&&aspect(s))
function fitRect(r,ratio){
 if(!r?.width||!r.height||!ratio||!Number.isFinite(ratio))return
 const width=Math.min(r.width,r.height*ratio)
 return rectAt(centerX(r),centerY(r),width,width/ratio)
}
function fitted(el,ratio){return fitRect(getBox(el),ratio)}
function editBounds(){
 const r=getBox(canvas),side=sequence.length>1&&!aiMode&&$('showSides').checked
 const W=canvas.clientWidth,H=canvas.clientHeight
 return rectAt(r.left+canvas.clientLeft+W/2+frameOffset(),r.top+canvas.clientTop+H/2,Math.max(1,side?W*.754:W-52),Math.max(1,H-46))
}
function frameOffset(){return 0}
// The paper is allowed to be asymmetric. The visible photograph is anchored to
// the same optical centre as the editor, including the instant print caption.
function placePaper(){
 if(!sheetVisible()||!viewport)return
 const area=document.querySelector('.proofArea'),r=getBox(canvas),c=$('pageCanvas')
 const {W,H,left,top,iw,ih}=viewport
 const px=contactMode?W/2:left+iw/2,py=contactMode?H/2:top+ih/2
 const bound=editBounds()
 const spread=room==='output'&&!contactMode&&sequence.length>1&&$('showSides').checked
 const unit=(document.body.classList.contains('mountedPrint') ? .91 : 1)*Math.min((spread?Math.min(bound.width,r.width*.55):bound.width)/(2*Math.max(px,W-px)),Math.max(1,r.height-58)/(2*Math.max(py,H-py)))
 c.style.setProperty('--paperPad',Math.min(W,H)*unit*.085+'px')
 sizeLayer(area,r)
 sizeLayer(c,{x:r.width/2-px*unit,y:r.height/2-py*unit,width:W*unit,height:H*unit})
}
function atRest(){
 const r=editBounds()
 return !aiMode&&!drag&&!split&&!peek&&!painting&&!shapeDrag&&Math.abs(dx)<1&&Math.abs(dy)<1&&z<=Math.min(r.width/w,r.height/h)*1.012
}
function filmSource(f){
 if(!f)return null
 const proof=developedPhoto(f)
 if(proof)return proof
 const previous=photosInMemory.get(f.id)
 if(previous&&previous.stamp===signatureFor(f))return previous.image
 const nodes=sampleNodes.get(f.id)
 for(const im of [nodes?.strip?.firstElementChild,nodes?.grid?.firstElementChild,f.preload]){
  if(usable(im))return im
 }
 return null
}
// Geometry-correct fallback while the full-resolution pipeline works.
const framedThumbs=new WeakMap()
function preparedPhoto(f,fallback){
 if(!f)return null
 const src=filmSource(f)||fallback,opts=f.d
 if(!usable(src)||src instanceof HTMLCanvasElement||!(opts.crop||opts.ratio||opts.rotation||opts.flip))return src
 const key=[src.currentSrc,opts.crop,opts.ratio,opts.rotation,opts.flip,opts.cx,opts.cy].join('|')
 const prior=framedThumbs.get(f)
 if(prior?.key===key)return prior.image
 const image=document.createElement('canvas'),turn=opts.rotation||0
 const width=src.naturalWidth,height=src.naturalHeight
 const W=turn%2?height:width,H=turn%2?width:height,ratio=opts.ratio||W/H,scale=1-(opts.crop||0)/100
 image.width=Math.max(1,Math.round(Math.min(W,H*ratio)*scale))
 image.height=Math.max(1,Math.round(Math.min(H,W/ratio)*scale))
 const left=(W-image.width)*((opts.cx||0)+100)/200,top=(H-image.height)*((opts.cy||0)+100)/200
 const ctx=image.getContext('2d',{colorSpace:'display-p3'})
 ctx.translate(W/2-left,H/2-top);ctx.scale(opts.flip?-1:1,1);ctx.rotate(turn*Math.PI/2)
 ctx.drawImage(src,-width/2,-height/2)
 framedThumbs.set(f,{key,image});return image
}
function noteSubmission(t){
 if(!device||!flight){presenting=0;return}
 presenting=t
 const complete=()=>{if(presenting===t){presenting=0;resumeTravel()}}
 device.queue.onSubmittedWorkDone().then(complete,complete)
}
function prepareFrame(f){
 if(!f?.thumb)return
 const url='/'+(f._proof||f.id+'-hd.jpg')
 if(f.preload?.getAttribute('src')===url)return
 const im=f.preload=new Image()
 im.decoding='async';im.onload=()=>{if(f.id===id&&refreshProof&&sheetVisible())previewOnPaper(f);queueWings();resumeTravel()}
 im.src=url
 preheated.push([f,im]);if(preheated.length>22){const [old,prev]=preheated.shift();if(old.preload===prev)old.preload=null}
}
function keepFrame(key,s,edit){
 if(!key||!usable(s))return
 const small=document.createElement('canvas'),k=Math.min(1,3072/Math.max(s.width,s.height))
 small.width=Math.max(1,Math.round(s.width*k));small.height=Math.max(1,Math.round(s.height*k))
 small.getContext('2d',{colorSpace:'display-p3'}).drawImage(s,0,0,small.width,small.height)
 photosInMemory.delete(key);photosInMemory.set(key,{image:small,stamp:signatureFor({id:key,d:edit})})
 if(photosInMemory.size>6)photosInMemory.delete(photosInMemory.keys().next().value)
}
function centerSource(wholePage=false){
 if(wholePage&&sheetVisible())return $('pageCanvas').dataset.frame===id?$('pageCanvas'):null
 if(sampleBuffer&&renderedId===id){
  if(sampleBuffer.surface)return sampleBuffer.surface
  if(room==='roll'&&$('rollCanvas').dataset.photo===id&&$('rollCanvas').dataset.render===String(seq))return $('rollCanvas')
  return transferSurface()
 }
 return preparedPhoto(active())||($('rollCanvas').dataset.photo===id?$('rollCanvas'):null)
}
// Keep an in-flight transition independent of a costly full-size proof conversion.
function transferSurface(){
 if(sampleBuffer.motion)return sampleBuffer.motion
 const {W,H,bytes}=sampleBuffer,step=Math.max(1,Math.ceil(Math.max(W,H)/2048))
 if(step===1)return proofSource()
 const layer=document.createElement('canvas'),w=layer.width=Math.max(1,Math.round(W/step)),h=layer.height=Math.max(1,Math.round(H/step))
 const image=new ImageData(w,h,{colorSpace:'display-p3'}),dst=image.data
 for(let y=0,j=0;y<h;y++){
  let i=Math.min(H-1,Math.floor((y+.5)*H/h))*W*4
  for(let x=0;x<w;x++){
   const k=i+Math.floor((x+.5)*W/w)*4
   dst[j++]=bytes[k]>>8;dst[j++]=bytes[k+1]>>8;dst[j++]=bytes[k+2]>>8;dst[j++]=255
  }
 }
 layer.getContext('2d',{colorSpace:'display-p3'}).putImageData(image,0,0)
 return sampleBuffer.motion=layer
}
function paperOpening(){
 const v=viewport,el=$('pageCanvas'),r=v&&fitted(el,v.W/v.H)
 if(!r||contactMode)return r
 const k=r.width/v.W,a=Math.min(v.iw,v.cw),b=Math.min(v.ih,v.ch),pos=positionFor()
 const full={x:r.x+k*(v.left+(v.iw-v.cw)*(v.cw>v.iw?pos.x/100:.5)),y:r.y+k*(v.top+(v.ih-v.ch)*(v.ch>v.ih?pos.y/100:.5)),width:v.cw*k,height:v.ch*k}
 return {x:r.x+k*(v.left+(v.iw-a)/2),y:r.y+k*(v.top+(v.ih-b)/2),width:a*k,height:b*k,full}
}
function focusBox(grid=false,paper=false,ratio=0){
 if(!id||room==='roll'&&overview)return
 const f=active(),src=preparedPhoto(f)
 ratio=ratio||(sampleBuffer?sampleBuffer.W/sampleBuffer.H:aspect(src)||f?.w/f?.h||1.5)
 if(room==='roll'){
  const tile=sampleNodes.get(id)?.grid?.firstElementChild,r=getBox(tile),bounds=getBox($('grid'))
  if(grid&&r?.width&&r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1)return {node:tile,box:fitRect(r,aspect(tile)||ratio)}
  const node=$('rollCanvas').hidden?$('rollPreview'):$('rollCanvas')
  return {node,box:fitted(node,ratio)}
 }
 if(sheetVisible())return {node:$('pageCanvas'),box:paper?getBox($('pageCanvas')):paperOpening()}
 if(resetView||img.hidden){
  const arriving=room==='edit'&&arrivalLayer
  return {node:img,box:arriving?getBox(arriving):fitRect(editBounds(),ratio)}
 }
 return {node:img,box:getBox(img)}
}
function sizeLayer(node,r){
 Object.assign(node.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'})
}
function captureSurface(s,r){
 if(!usable(s)||!r?.width||!r.height)return
 const c=document.createElement('canvas'),W=s.naturalWidth||s.width,H=s.naturalHeight||s.height,k=Math.min(1,Math.min(previewLimit(),3584)/Math.max(W,H))
 c.width=Math.max(1,Math.round(W*k));c.height=Math.max(1,Math.round(H*k))
 const ctx=c.getContext('2d',{colorSpace:'display-p3'})
 ctx.imageSmoothingQuality='high';ctx.drawImage(s,0,0,c.width,c.height)
 c.className='floatPhoto';c.setAttribute('aria-hidden','true')
 sizeLayer(c,r);document.body.append(c)
 return c
}
function photoPose(s,r){
 if(r.tilt)return {transform:'translate3d('+centerX(r)+'px,'+centerY(r)+'px,0) '+r.tilt+' scale('+Math.min(r.width/s.width,r.height/s.height)+') translate(-50%,-50%)',clipPath:'inset(0% 0%)'}
 if(r.full){
  const v=r.full,p=[(r.y-v.y)/v.height,1-(r.x+r.width-v.x)/v.width,1-(r.y+r.height-v.y)/v.height,(r.x-v.x)/v.width]
  return {transform:'translate3d('+v.x+'px,'+v.y+'px,0) scale('+Math.max(v.width/s.width,v.height/s.height)+')',clipPath:'inset('+p.map(x=>Math.max(0,100*x)+'%').join(' ')+')'}
 }
 const sw=s._landingRatio?s.height*s._landingRatio:s.width
 const scale=Math.max(r.width/sw,r.height/s.height)
 const width=sw*scale,height=s.height*scale
 return {
  transform:'translate3d('+(centerX(r)-width/2)+'px,'+(centerY(r)-height/2)+'px,0) scale('+scale+')',
  clipPath:'inset('+Math.max(0,50-50*r.height/height)+'% '+Math.max(0,50-50*r.width/width)+'%)'
 }
}
function travelLayer(s,from,to,duration,easing,light=1,fan=0){
 if(!s||!from?.width||!to?.width)return
 if(light!==1&&s._leg)s._startFilter=getComputedStyle(s).filter
 s.getAnimations().forEach(a=>a.cancel())
 Object.assign(s.style,{left:'0',top:'0',width:s.width+'px',height:s.height+'px',transformOrigin:'0 0',objectFit:'fill'})
 if(s._landingRatio){s.style.width=s.height*s._landingRatio+'px';s.style.objectFit='cover'}
 const a=photoPose(s,from),b=photoPose(s,to)
 if(light!==1){
  a.filter=s._startFilter||s.style.filter||'brightness('+(light>1?.65:1)+')'
  b.filter=light>1?'brightness(1) saturate(1)':'brightness(.58) saturate(.82)'
  s.style.filter='';s._startFilter=''
 }
 let mid=null
 const frames=[a,b]
 if(fan){
  const front=light>1,outer=front?from:to,main=front?to:from
  const side=front?fan:-fan
  const reach=Math.min(main.width*.48+outer.width*.17,getBox(viewHost()).width*.42)
  const lifted=Math.min(main.height*(front?.84:.88),Math.max(outer.width,main.width*.47)/aspect(s))
  mid=rectAt(centerX(main)+side*reach,centerY(main)-(front?18:0),lifted*aspect(s),lifted)
  mid.tilt='perspective(1200px) rotateZ('+(side*(front?-3:2))+'deg) rotateY('+(side*(front?-12:8))+'deg) rotateX(0deg)'
  const pose=photoPose(s,mid)
  pose.filter=front?'brightness(.94) saturate(.98)':'brightness(.79) saturate(.93)'
  pose.offset=.43
  frames.splice(1,0,pose)
  s.style.zIndex=front?25:26
  s.animate([{zIndex:front?25:26},{zIndex:front?27:24}],{duration:duration*.36,easing:'cubic-bezier(.96,0,1,.04)',fill:'forwards'})
 }else{s.style.zIndex=25}
 const anim=s.animate(frames,{duration,easing,fill:'both'})
 s._leg={start:from,end:to,anim,mid}
 return anim
}
function liveBox(el){
 const leg=el?._leg
 if(!leg)return getBox(el)
 let t=leg.anim.effect.getComputedTiming().progress??0
 let {start,end,mid}=leg
 if(leg.points){
  const seg=t<.38?0:t<.69?1:2
  start=leg.points[seg];end=leg.points[seg+1];t=(t-[0,.38,.69][seg])/[.38,.31,.31][seg]
 }
 if(mid){if(t<.43){end=mid;t/=.43}else{start=mid;t=(t-.43)/.57}}
 return Object.fromEntries(['x','y','width','height'].map(k=>[k,start[k]+(end[k]-start[k])*t]))
}
function queueWings(){
 if(!sideRAF)sideRAF=requestAnimationFrame(()=>{sideRAF=0;syncWings()})
}
// Only a narrow exposed part of each card is interactive. The underlying card
// extends beneath the main photo and is clipped to the latter's outside edge.
function wingRect(side,host,main){
 const local=room==='roll',edge=side<0?main.x:main.x+main.width
 const free=side<0?edge-host.left:host.right-edge
 const width=Math.max(0,Math.min(free-(local?3:12),host.width*(local?.105:.095),main.width*.32))
 const height=Math.max(0,Math.min(main.height*.82,host.height*.8))
 return rectAt(edge+side*width/2,centerY(main)+Math.min(7,height*.025),width,height)
}
function deckBox(side,exposed){
 const width=exposed.width*2.35
 return rectAt(centerX(exposed)-side*(width-exposed.width)/2,centerY(exposed),width,exposed.height)
}
function endFlight(keep=null){
 ++journey
 const old=flight;flight=null
 document.body.classList.remove('holdingCenter')
 if(old){
  clearTimeout(old.timeout)
  old.port?.remove()
  old.target?.classList.remove('landing')
  if(old.el&&old.el!==keep)old.el.remove()
  if(old.out&&old.out!==keep)old.out.remove()
  old.matte?.remove()
 }
 document.body.classList.remove('travelling','swapping')
 queueWings()
}
function holdForReal(f){
 if(f!==flight||f.handing)return
 const onPaper=sheetVisible()
 const node=focusBox(f.type==='route',f.sheet)?.node
 const ready=room==='roll'?usable(node)&&(node.dataset.photo||node.dataset.key||id)===id:onPaper?printSource===id&&!!pageSource&&$('pageCanvas').dataset.frame===id:!!(arrivalLayer&&room==='edit'&&resetView)||!presenting&&!img.hidden&&renderedId===id
 if(!ready){
  f.waiting=true
  if(node instanceof HTMLImageElement&&!f.watched){f.watched=true;node.addEventListener('load',resumeTravel,{once:true})}
  return
 }
 f.waiting=false
 const box=focusBox(f.type==='route',f.sheet)?.box
 const last=liveBox(f.el)
 if(f.coilRoute&&room==='edit'&&box&&last&&f.corrected){
  f.el.getAnimations().forEach(a=>a.cancel());Object.assign(f.el.style,photoPose(f.el,box))
 }
 if(!f.corrected&&box&&last&&Math.max(...['x','y','width','height'].map(k=>Math.abs(box[k]-last[k])))>(f.coilRoute ? .25 : 2)){
  if(f.coilRoute)f.el._landingRatio=box.width/box.height
  f.corrected=true
  const settle=travelLayer(f.el,last,box,138,centerCurve)
  if(settle)settle.onfinish=()=>holdForReal(f);else endFlight()
  return
 }
 f.handing=true;f.matte?.remove();f.matte=null
 f.target?.classList.remove('landing')
 document.body.classList.remove('travelling','swapping','holdingCenter')
 // One complete composited frame with both layers present before hand-off.
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(f!==flight)return
  if(!f.el||reduced()){endFlight();return}
  const dissolve=f.el.animate([{opacity:1},{opacity:0}],{duration:210*motionFactor(),easing:travelEase,fill:'forwards'})
  dissolve.onfinish=()=>{if(f===flight)endFlight()}
 }))
}
function resumeTravel(){
 queueWings()
 const f=flight
 if(!f||f.key!==id)return
 if(f.deferred)requestAnimationFrame(()=>runSwap(f))
 else if(f.waiting)requestAnimationFrame(()=>holdForReal(f))
}
function revealPhoto(){resumeTravel()}
function openFlight(f){
 flight=f
 if(f.el||f.out)document.body.classList.add('holdingCenter')
 f.timeout=setTimeout(()=>{if(f===flight)endFlight()},18000)
 document.body.classList.add(f.type==='route'?'travelling':'swapping')
 return f
}
const furniture={
 roll:'#sourceRail,#collection .rollTitle,#collection .bar,#contactInfo>.row,#contactInfo>.wide,#contactInfo>.cutActions',
 edit:'main>.tools,.histbox,#tabs,#subTools,#inspector,.feedback,.approve',
 print:'#labHeading,#paperDialog section,#paperDialog>.row:last-child',
 output:'#export>.row,#grades,.gradeInfo,#export .sheet,#dest,#summary'
}
function fadeControls(){
 const previous=document.querySelector('.departingTools')
 previous?.remove()
 const ghost=document.createElement('div')
 ghost.className='departingTools';ghost.inert=true
 const seen=new Set()
 for(const area of document.querySelectorAll(furniture[room])){
  if(!area.clientHeight)continue
  const bounds=getBox(area)
  const controls=area.matches('button')?[area]:area.querySelectorAll('button,select,.slider,summary,h3')
  for(const node of controls){
   if(seen.has(node)||seen.size>=21||node.closest('.slider')&&node.tagName==='BUTTON')continue
   const r=getBox(node)
   if(!r.width||r.bottom>bounds.bottom+2||r.top<bounds.top-2)continue
   seen.add(node)
   const clone=node.cloneNode(true)
   for(const el of [clone,...clone.querySelectorAll('*')]){
    el.removeAttribute('id');el.removeAttribute('onclick');el.removeAttribute('autofocus')
   }
   const style=getComputedStyle(node)
   Object.assign(clone.style,{position:'absolute',margin:'0',color:style.color,backgroundColor:style.backgroundColor,font:style.font,borderRadius:style.borderRadius,padding:style.padding,overflow:'hidden'})
   sizeLayer(clone,r);ghost.append(clone)
  }
 }
 if(!ghost.childElementCount)return
 document.body.append(ghost)
 const exit=ghost.animate([{opacity:.93,translate:'0 0'},{opacity:0,translate:'0 -8px'}],{duration:145*motionFactor(),easing:travelEase,fill:'forwards'})
 exit.onfinish=exit.oncancel=()=>ghost.remove()
}
function animateFurniture(next,dir,origin,duration){
 const selected=$('workflow').querySelector('.on')
 if(origin&&selected){
  const dest=getBox(selected),marker=$('routeMarker')
  marker.getAnimations().forEach(a=>a.cancel())
  marker.style.top=(dest.bottom-2)+'px';marker.style.width=origin.width+'px';marker.style.left=origin.x+'px';marker.style.transformOrigin='0 50%'
  marker.animate([{opacity:.95,transform:'none'},{opacity:.95,transform:'translateX('+(dest.x-origin.x)+'px) scaleX('+dest.width/origin.width+')'}],{duration,easing:routeCurve})
 }
 const nodes=[...document.querySelectorAll(furniture[next])].filter(n=>n.clientHeight)
 nodes.forEach((n,i)=>{
  n._slide?.cancel()
  n._slide=n.animate([{opacity:0,translate:'0 17px'},{opacity:1,translate:'0 0'}],{duration:duration*.72,delay:duration*(.115+Math.min(i,5)*.021),fill:'backwards',easing:routeCurve})
 })
}
function showBorder(f,r,duration){
 if(!sheetVisible()||contactMode||f.sheet)return
 const page=getBox($('pageCanvas')),paper=el('div','')
 paper.className='floatingPaper'
 sizeLayer(paper,page)
 paper.style.transformOrigin=(centerX(r)-page.x)+'px '+(centerY(r)-page.y)+'px'
 document.body.append(paper);f.matte=paper
 const k=Math.max(.16,Math.min(.78,r.width/page.width,r.height/page.height)*.92)
 paper.animate([{transform:'scale('+k+')',opacity:0},{opacity:1,offset:.26},{transform:'scale(1)',opacity:1}],{duration:duration*.92,delay:duration*.04,fill:'both',easing:routeCurve})
}
function startRoom(next){
 if(next===room||reduced()||overview||!id)return
 const dir=Math.sign(route.indexOf(next)-route.indexOf(room))
 fadeControls()
 const origin=getBox($('workflow').querySelector('.on'))
 const sheet=sheetVisible()&&((room==='print'&&next==='output'&&printMode)||(room==='output'&&next==='print'))
 // Resize the same paper about its image centre, independently of the rear cards.
 if(sheet&&sheetVisible()&&!flight){
  const page=$('pageCanvas'),before=getBox(page)
  page._spread?.cancel()
  requestAnimationFrame(()=>{
   if(room!==next||!sheetVisible())return
   placePaper();syncWings();animateFurniture(next,dir,origin,380*motionFactor())
   const after=getBox(page)
   if(!after.width||!before.width||Math.abs(before.width-after.width)<1)return
   const start='translate('+(centerX(before)-centerX(after))+'px,'+(centerY(before)-centerY(after))+'px) scale('+before.width/after.width+')'
   page._spread=page.animate([{transform:start},{transform:'none'}],{duration:540*motionFactor(),easing:routeCurve})
  })
  return
 }
 const from=focusBox(true,sheet)
 const existing=flight?.key===id&&!flight.handing?flight.el:null
 const box=liveBox(existing)||from?.box
 const src=existing||centerSource(sheet)||from?.node
 const layer=existing||captureSurface(src,box)
 const reverse=existing&&flight?.fromRoom===next
 const duration=motionFactor()*(reverse?Math.max(165,Math.round(498*(existing._leg?.anim.effect.getComputedTiming().progress??1))):498)
 if(existing)existing._leg?.anim.pause()
 if(existing&&flight?.port)document.body.append(existing)
 endFlight(layer)
 const f=openFlight({type:'route',key:id,fromRoom:room,el:layer,sheet})
 requestAnimationFrame(()=>{
  if(f!==flight)return
  if(next==='edit'||next==='output'){if(id&&!resetView)fit()}
  animateFurniture(next,dir,origin,duration)
  if(sheetVisible())placePaper()
  const to=focusBox(true,sheet)
  if(!layer||!to?.box||!box){endFlight();return}
  f.target=to.node
  to.node.classList.add('landing')
  if(sheetVisible())showBorder(f,to.box,duration,dir)
  syncWings()
  const main=travelLayer(layer,box,to.box,duration,routeCurve)
  if(!main){endFlight();return}
  main.onfinish=()=>holdForReal(f)
 })
}
function switchPhoto(next){
 if(!id||overview||!active()||id===next.id)return
 paperVeil?.remove();paperVeil=null
 if(reduced()||sheetVisible()&&contactMode){endFlight();return}
 const rows=room==='roll'?gridRows:sequence
 const dir=stepDirection||(rows.indexOf(next)>=rows.indexOf(active())?1:-1)
 const sheet=sheetVisible(),before=focusBox(false,sheet)
 if(!before?.box)return
 const vertical=room==='roll'&&!!mateById.get(id)&&mateById.get(id)===mateById.get(next.id)
 const node=vertical?null:wingFor(next.id,dir)
 const incoming=!vertical&&flight?.leaving===next.id?flight.out:null
 const currentLayer=flight?.key===id&&!flight.handing?(flight.el||(!incoming&&flight.out)||null):null
 const wingSource=node?._source||node?.firstElementChild
 const wingLight=node?getComputedStyle(node).filter:''
 const beforeBox=liveBox(currentLayer)||before.box
 const begin=liveBox(incoming)||(room==='edit'&&node?._sweep?.playState==='running'?getBox(node):null)||node?._deck||deckBox(dir,wingRect(dir,getBox(viewHost()),before.box))
 const src=currentLayer||centerSource(sheet)
 if(!currentLayer&&sampleBuffer&&renderedId===id&&seq===ticket&&!lastFast&&overlay===-1&&!aiMode){
  if(sheet&&pageSource&&printSource===id&&!refreshProof)rememberProof(active(),pageSource,Math.max(pageSource.width,pageSource.height))
  else if(!sheet&&src)keepFrame(id,src,d)
 }
 const outgoing=currentLayer||captureSurface(src,beforeBox)
 if(currentLayer)currentLayer._leg?.anim.pause()
 if(incoming){incoming._leg?.anim.pause();flight.out=null;if(incoming._leg)incoming._leg.anim.onfinish=null}
 if(flight?.port){
  for(const moving of [outgoing,incoming])if(moving)document.body.append(moving)
 }
 endFlight(outgoing)
 prepareFrame(next)
 const early=incoming||(usable(wingSource)&&begin?.width?captureSurface(wingSource,begin):null)
 if(outgoing)outgoing.style.zIndex=26
 if(early)early.style.zIndex=25
 if(early&&!incoming)early.style.filter=wingLight||'brightness(.65)'
 const f=openFlight({type:'swap',key:next.id,leaving:id,dir,el:early,out:outgoing,from:begin,old:beforeBox,sheet,next,deferred:true,vertical})
 if(room==='edit'&&$('showSides').checked)editorPort(f)
 requestAnimationFrame(()=>runSwap(f))
}
function runSwap(f){
 if(f!==flight||!f.deferred||id!==f.key)return
 const loaded=sheetVisible()?printSource===id&&!!pageSource&&$('pageCanvas').dataset.frame===id:renderedId===id&&!img.hidden
 const source=loaded?centerSource(f.sheet):preparedPhoto(f.next)
 if(f.sheet&&!loaded){if(usable(source)&&refreshProof)previewOnPaper(f.next);return}
 if(!f.el&&!usable(source))return
 const dest=focusBox(false,f.sheet,aspect(source)||aspect(f.el))
 if(!dest?.box)return
 f.deferred=false
 const to=dest.box,side=f.dir,host=getBox(viewHost())
 f.target=dest.node
 f.target.classList.add('landing')
 const from=f.from?.width>=12?f.from:rectAt(centerX(to)+side*host.width*.48,centerY(to),to.width*.45,to.height*.56)
 f.el=f.el||captureSurface(source,from)
 if(!f.el){endFlight();return}
 document.body.classList.add('holdingCenter')
 syncWings()
 if(f.vertical)return verticalSource(f,to)
 if(room==='edit'&&$('showSides').checked)return slideEditor(f,from,to,host)
 const previous=wingFor(f.leaving,-side)
 const end=previous?._deck||deckBox(-side,wingRect(-side,host,to))
 const physical=room==='print'||room==='output'
 const duration=(physical?425:385)*motionFactor()
 const shuffle='cubic-bezier(.36,.09,.19,1)'
 if(f.out){
  const anim=physical?shuffleCard(f.out,f.old,end,-side,false,duration):travelLayer(f.out,f.old,end,duration,shuffle,.6,side)
  if(anim)anim.onfinish=()=>{if(f===flight){f.out?.remove();f.out=null;queueWings();if(room!=='roll')document.body.classList.remove('swapping')}}
 }
 const flip=physical?shuffleCard(f.el,from,to,side,true,duration):travelLayer(f.el,from,to,duration,shuffle,2,side)
 if(flip)flip.onfinish=()=>holdForReal(f);else endFlight()
}
function focusScroll(e){
 if(e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY)*1.14||overview||sequence.length<2||sheetVisible()&&contactMode)return false
 if(room==='edit'&&!atRest()&&!resetView)return false
 e.preventDefault()
 const t=performance.now()
 if(t-swipeLast>155)swipeAmount=0
 swipeLast=t
 if(t>hoverLock){
  swipeAmount+=e.deltaX*(e.deltaMode===1?20:1)
  if(Math.abs(swipeAmount)>42){stepInOrder(Math.sign(swipeAmount));swipeAmount=0;hoverLock=t+330}
 }
 return true
}
function initMotion(){
 const host=document.createElement('div')
 host.id='wingStage';host.hidden=true;document.body.append(host)
 for(const target of [host,document.querySelector('.lightTable'),document.querySelector('.proofArea')]){
  target.addEventListener('wheel',e=>{if(focusScroll(e))e.stopImmediatePropagation()},{capture:true,passive:false})
 }
 const pane=document.querySelector('.lightTable')
 pane.closest('aside').addEventListener('scroll',queueWings,{passive:true,capture:true})
 let touch
 canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch'||!e.isPrimary||sequence.length<2||!atRest()||[2,6].includes(panel))return
  touch={id:e.pointerId,x:e.clientX,y:e.clientY}
 },true)
 canvas.addEventListener('pointerup',e=>{
  if(!touch||e.pointerId!==touch.id)return
  const x=e.clientX-touch.x,y=e.clientY-touch.y;touch=null
  if(Math.abs(x)>46&&Math.abs(x)>Math.abs(y)*1.6&&!painting&&!shapeDrag)stepInOrder(x<0?1:-1)
 },true)
 canvas.addEventListener('pointercancel',()=>touch=null)
 const observer=new ResizeObserver(queueWings)
 for(const item of [canvas,pane,$('pageCanvas'),document.querySelector('.proofArea')])observer.observe(item)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)endFlight()})
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&flight?.waiting)endFlight()})
}
function turnStock(dir){
 if(reduced()||!sheetVisible())return
 if(flight)endFlight()
 const canvas=$('pageCanvas')
 canvas._turn?.cancel()
 const v=viewport
 if(!v)return
 canvas.style.transformOrigin='50% '+(100*(v.top+v.ih/2)/v.H)+'%'
 canvas._turn=canvas.animate([{opacity:.91},{opacity:1}],{duration:240*motionFactor(),easing:travelEase})
}
