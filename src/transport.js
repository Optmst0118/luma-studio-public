// Route the thumbnails through the same gate as the travelling cassette.
function windContactRows(cells,gate,forward){
 if(!gate?.width||reduced())return
 const levels=[...new Set(cells.map(item=>Math.round(item.r.top)))].sort((a,b)=>a-b)
 const count=Math.max(1,levels.length)
 for(const item of cells){
  if(item.key===id)continue
  const row=levels.indexOf(Math.round(item.r.top)),r=item.r
  const col=cap((centerX(r)-gate.x)/innerWidth)
  const delay=215*row/count+(row%2?1-col:col)*58
  const n=el('div','');n.className='flowCell windFrame'
  if(item.src){const im=new Image();im.src=item.src;n.append(im)}
  sizeLayer(n,r);document.body.append(n)
  const tx=centerX(gate)-centerX(r),ty=centerY(gate)-centerY(r)
  const frames=[
   {transform:'translate3d(0,0,0) perspective(840px) rotateY(0deg) scale(1)',opacity:1},
   {transform:'translate3d('+tx*.68+'px,'+ty*.34+'px,0) perspective(840px) rotateY(-27deg) scale(.46)',opacity:1,offset:.46},
   {transform:'translate3d('+tx+'px,'+ty+'px,0) perspective(840px) rotateY(-74deg) scale(.12)',opacity:.12}]
  if(!forward){frames.reverse();frames[1].offset=.54}
  const when=forward?delay:442-delay*.67
  filmPlay(n,frames,{delay:when,duration:302,easing:'cubic-bezier(.36,.03,.24,1)'},true)
  if(!forward)filmPlay(item.node,[{opacity:0},{opacity:1}],{delay:when+184,duration:130})
 }
}
function gateJourney(node,from,to,forward,gate){
 if(!gate?.width)return travelLayer(node,from,to,550*motionFactor(),routeCurve)
 const photo=forward?from:to,main=forward?to:from
 const at=rectAt(centerX(gate)+12,centerY(gate)+10,gate.width*.8,gate.height*.72)
 at.tilt='perspective(750px) rotateY(-54deg) rotateZ(-5deg)'
 const unfolded=rectAt(centerX(main)*.64+centerX(gate)*.36,centerY(main)*.62+centerY(gate)*.38,main.width*.52,main.height*.52)
 unfolded.tilt='perspective(960px) rotateY(9deg) rotateZ(2deg)'
 const frames=[photoPose(node,photo),{...photoPose(node,at),offset:.36},{...photoPose(node,unfolded),offset:.65},photoPose(node,main)]
 if(!forward){frames.reverse();frames[1].offset=.35;frames[2].offset=.64}
 node.getAnimations().forEach(a=>a.cancel())
 Object.assign(node.style,{left:'0',top:'0',width:node.width+'px',height:node.height+'px',transformOrigin:'0 0',zIndex:25})
 for(const f of frames)f.easing='cubic-bezier(.31,.1,.23,1)'
 return node.animate(frames,{duration:782*motionFactor(),fill:'both'})
}
function verticalSource(f,dest){
 const entering=f.next===mateById.get(f.next.id)?.jpg?1:-1
 const frames=(n,box,dir)=>{
  Object.assign(n.style,{transformOrigin:'0 0',left:'0',top:'0',width:n.width+'px',height:n.height+'px',filter:'none'})
  const pose=photoPose(n,box)
  const edge={...pose,transform:'translateY('+(entering*dir*box.height)+'px) '+pose.transform,clipPath:entering*dir>0?'inset(0 0 100% 0)':'inset(100% 0 0 0)'}
  return n.animate(dir===1?[edge,pose]:[pose,edge],{duration:370*motionFactor(),easing:'cubic-bezier(.36,.04,.16,1)',fill:'both'})
 }
 if(f.out)frames(f.out,f.old,-1).onfinish=()=>{if(f===flight){f.out.remove();f.out=null}}
 frames(f.el,dest,1).onfinish=()=>holdForReal(f)
}
function alignDeck(half,frames,side){
 // Keep the physical card associated with its frame while depths change.
 const used=new Set(frames.map(f=>f.id)),assigned=new Set()
 for(const n of [...half.children]){
  if(n.dataset.key&&!used.has(n.dataset.key)){
   if(flight?.type==='swap'&&flight.key===n.dataset.key){n.remove();continue}
   retireCard(n)
  }
  n.removeAttribute('id')
 }
 for(const [j,f] of frames.entries()){
  let n=[...half.children].find(v=>v.dataset.key===f.id)
  if(!n)n=[...half.children].find(v=>v.hidden&&!v.dataset.key&&!assigned.has(v))
  if(!n)n=deckButton(half,half.children.length,side)
  if(half.children[j]!==n)half.insertBefore(n,half.children[j]||null)
  assigned.add(n)
  if(j===0)n.id=side<0?'wingPrev':'wingNext'
 }
}
function shuffleCard(s,from,to,side,front,duration){
 const outer=front?from:to,focus=front?to:from,bounds=getBox(viewHost())
 const reach=Math.min(focus.width*.51+outer.width*.38,bounds.width*.41)
 const mid=(height,distance,y,yaw,roll,pitch)=>{
  const h=Math.min(height*focus.height,Math.max(focus.width*.69,outer.width)/aspect(s))
  return {...rectAt(centerX(focus)+side*reach*distance,centerY(focus)+focus.height*y,h*aspect(s),h),
   tilt:'perspective(1200px) rotateZ('+side*roll+'deg) rotateY('+side*yaw+'deg) rotateX('+pitch+'deg)'}
 }
 const through=front?[mid(.89,.99,-.045,24,10,-8),mid(1.015,.56,-.058,-12,-4,4)]:[mid(.94,.49,.032,17,-6,-3),mid(.82,.92,.04,-14,8,7)]
 s.getAnimations().forEach(a=>a.cancel())
 Object.assign(s.style,{transformOrigin:'0 0',left:'0',top:'0',width:s.width+'px',height:s.height+'px'})
 // Keep the same transform list all the way through. Perspective matrix
 // decomposition between unequal lists can shear a portrait mid-flight.
 const natural=r=>({...fitRect(r,aspect(s)),tilt:r.tilt||'perspective(1200px) rotateZ(0deg) rotateY(0deg) rotateX(0deg)'})
 const points=[from,...through,to].map(natural)
 const frames=points.map((r,i)=>{
  const strength=(front?[.88,.97,1,1]:[1,.99,.94,.88])[i]
  const shade=(front?[6,20,19,4]:[4,14,9,6])[i]
  return {...photoPose(s,r),offset:[0,.38,.69,1][i],filter:'brightness('+strength+')',boxShadow:'0 '+shade+'px '+(shade*2+4)+'px #0006'}
 })
 const anim=s.animate(frames,{duration,easing:'cubic-bezier(.32,.055,.23,1)',fill:'both'})
 s._leg={start:from,end:to,anim,points}
 s.animate([{zIndex:front?25:26},{zIndex:front?27:24}],{duration:duration*.34,easing:'steps(1,end)',fill:'forwards'})
 return anim
}


// Both travelling cards remain in viewport coordinates inside a single mask.
// Never fit the outgoing image to the width of the narrow clickable gutter.
function editorPort(f){
 const b=getBox(viewHost()),port=f.port=el('div','')
 port.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:25;clip-path:inset('+[b.top,innerWidth-b.right,innerHeight-b.bottom,b.left].join('px ')+'px)'
 document.body.append(port)
 for(const node of [f.out,f.el])if(node)port.append(node)
 if(f.el&&!f.el._leg){
  Object.assign(f.el.style,{left:'0',top:'0',transformOrigin:'0 0',width:f.el.width+'px',height:f.el.height+'px'},photoPose(f.el,f.from))
 }
}
function slideEditor(f,from,to,host){
 const parked=wingFor(f.leaving)
 const end=parked?._deck||rectAt(centerX(f.old)-host.width*f.dir,centerY(f.old),f.old.width,f.old.height)
 const duration=405*motionFactor(),ease='cubic-bezier(.28,.025,.18,1)'
 const leg=(node,start,stop,arrive)=>{
  const prior=node._leg?getComputedStyle(node).transform:''
  const light=getComputedStyle(node).filter
  node.getAnimations().forEach(a=>a.cancel())
  f.port.append(node)
  Object.assign(node.style,{left:'0',top:'0',width:node.width+'px',height:node.height+'px',transformOrigin:'0 0',objectFit:'fill',zIndex:arrive?26:25})
  const a=photoPose(node,start),b=photoPose(node,stop)
  if(prior&&prior!=='none')a.transform=prior
  a.filter=light==='none'?'brightness(1) saturate(1)':light
  b.filter=arrive?'brightness(1) saturate(1)':'brightness(.58) saturate(.84)'
  const anim=node.animate([a,b],{duration,easing:ease,fill:'both'})
  node._leg={start,end:stop,anim}
  return anim
 }
 if(f.out)leg(f.out,f.old,end,false)
 const anim=leg(f.el,from,to,true)
 anim.onfinish=()=>{
  if(flight!==f)return
  const n=wingFor(f.leaving)
  if(n){
   n._sweep?.cancel()
   n.classList.remove('returnSlot')
   if(!n._source&&f.out)paintDeck(n,recordsById.get(f.leaving),f.out,null,false)
  }
  // Overlap one composited frame with the exact parked thumbnail before disposal.
  requestAnimationFrame(()=>{if(flight!==f)return
   f.out?.remove();f.out=null
   holdForReal(f)
  })
 }
}

// One play head drives the film, the cassette and both sides of the route.
// A row is a material strip: every frame shares its boundary with the next.
let winding=null
function captureFilm(area){
 const grid=area==='grid',gate=getBox($(grid?'rollGlyph':'takeUp')),clips=getBox($(area))
 if(!gate?.width||!clips?.width)return
 const group=[]
 for(const item of visibleFrames(area)){
  const im=item.node.querySelector('img')
  let row=group.at(-1)
  if(!row||grid&&Math.abs(row.top-item.r.top)>3){
   row={top:item.r.top,frames:[]};group.push(row)
  }
  row.frames.push({...item,im})
 }
 return {group,gate,clips,area}
}
function endWinding(){
 const w=winding
 if(!w)return
 winding=null;cancelAnimationFrame(w.tick)
 w.g.canvas.remove();w.g.recover=null
 w.drum?.remove()
 if(reelTravel===w.drum)reelTravel=null
 document.body.classList.remove('windStage')
}
function windFilmRoute(next){
 const previous=room,contact=room==='roll'||next==='roll',forward=route.indexOf(next)>route.indexOf(previous)
 if(pendingCoil){pendingCoil.stopped=true;pendingCoil.node.remove();pendingCoil=null}
 const g=ribbonSurface('transfer')
 if(!g||!getBox($(room==='roll'?'rollGlyph':'takeUp')).width)return false
 if(winding&&winding.to&&((winding.next===room&&winding.previous===next)||(winding.next===next&&winding.previous===room))){
  const w=winding
  w.rate=-w.rate
  return true
 }
 const start=captureFilm(previous==='roll'?'grid':'strip')
 if(!start?.group.length)return false
 const current=getBox(reelTravel)
 stopFilmMotion()
 if(current?.width)start.gate=current
 const drum=document.createElement('span')
 drum.className='shuttle routedReel';drum.setAttribute('aria-hidden','true')
 dressCassette(drum,reelKey(loadedAlbum(),true))
 const frame=g.canvas;frame.className='ribbonGL transportMesh'
 document.body.append(frame,drum);reelTravel=drum
 const w=winding={g,from:start,previous,next,drum,rate:1,pos:0,milliseconds:(contact?1080:716)*motionFactor(),contact,forward}
 document.body.classList.add('windStage')
 g.recover=endWinding
 const tick=t=>{
  if(w!==winding)return
  try{
   if(!w.to){
    if(room!==next)return endWinding()
    if(next!=='roll')showFilmFrame('strip',id,true)
    w.to=captureFilm(next==='roll'?'grid':'strip')
    if(!w.to?.group.length)return endWinding()
    w.time=t
   }
   w.pos=cap(w.pos+Math.min(44,Math.max(0,t-w.time))*w.rate/w.milliseconds);w.time=t
   const p=w.pos,a=w.from.gate,b=w.to.gate
   const roll=contact?ribbonEase((p-.309)/.382):ribbonEase(p)
   const mix=(v,q)=>v+(q-v)*roll,sw=Math.sin(Math.PI*roll)
   const x=mix(centerX(a),centerX(b))-sw*(contact?36:0)
   const y=mix(centerY(a),centerY(b))-sw*(contact?19:3)
   const width=mix(a.width,b.width)*(1+.18*sw),height=mix(a.height,b.height)*(1+.18*sw)
   drum.style.transform='translate3d('+x+'px,'+y+'px,0) perspective(570px) rotateY('+((forward?-1:1)*27*sw)+'deg) rotateZ('+(-6*sw)+'deg) scale('+width/50+','+height/100+') translate(-50%,-50%)'
   const capEnd=drum.querySelector('.capEnd'),wrapper=drum.querySelector('.wrapper')
   if(capEnd)capEnd.style.backgroundPositionX=p*800+'%'
   if(wrapper)wrapper.style.backgroundPositionX=100*(1-Math.cos(p*4*Math.PI))+'%'
   g.start(innerWidth,innerHeight)
   const phase=contact?.347:.507
   if(p<=phase)feedStage(g,w.from,ribbonEase(p/phase),x+width*.37,y,height,false)
   if(p>=1-phase)feedStage(g,w.to,ribbonEase((1-p)/phase),x+width*.37,y,height,true)
   g.flush()
   if(w.rate===1&&p===1||w.rate===-1&&p===0){endWinding();return}
   w.tick=requestAnimationFrame(tick)
  }catch(e){console.warn('Film transfer',e);endWinding()}
 }
 w.tick=requestAnimationFrame(tick)
 return true
}
function feedStage(g,layout,amount,gateX,gateY,height,arriving){
 const grid=layout.area==='grid',b=layout.clips,N=layout.group.length
 for(let k=0;k<N;k++){
  const row=layout.group[k],frames=row.frames
  const p=grid?ribbonEase((amount-.43*(N-1-k)/Math.max(1,N-1))/.57):amount
  if(p>=1)continue
  const first=frames[0].r,last=frames.at(-1).r
  const start=Math.max(b.left,first.left),end=Math.min(last.right,b.right)
  const length=end-start,travel=length*p
  const y0=grid?centerY(first):centerY(b),h0=grid?first.height:b.height
  const dx=start-gateX,dy=y0-gateY
  const turn=Math.sin(p*Math.PI)
  for(const [j,item] of frames.entries()){
   const prev=frames[j-1]?.r,nxt=frames[j+1]?.r
   const l=prev?(prev.right+item.r.left)*.5:first.left
   const r=nxt?(nxt.left+item.r.right)*.5:last.right
   if(r<start+travel||l>end)continue
   const src=usable(item.im)?item.im:preparedPhoto(recordsById.get(item.key))
   const slot=g.layer(src,'',(r-l)/(.77*h0))
   g.run(grid?14:22,u=>{
    const distance=cap(l+(r-l)*u-start-travel,0,length-travel)
    const v=distance/length
    const curl=Math.exp(-distance/(h0*.92))*Math.min(1,p*9)
    const rate=grid?p+.94*(1-p)*curl:p
    const x=gateX+distance+dx*(1-rate)
    const y=gateY+dy*(1-rate)-turn*(grid?23:9)*Math.sin(Math.PI*v)
    const z=turn*(1-curl)*Math.sin(v*4.4+.12)*h0*.37
    const h=h0+(height*.78-h0)*rate
    return [x,y,z,0,h*Math.cos(.42*turn),h*(.28*turn+.45*curl),3*turn,(distance+travel)/15,turn*.7]
   },slot,j,null)
  }
 }
}


function shelfTransport(origin,dest,start,rewind){
 if(!origin?.width||!dest||!getBox(dest)?.width||!start?.group.length)return false
 const g=ribbonSurface('transfer')
 if(!g)return false
 const finish=getBox(dest),drum=document.createElement('span')
 dressCassette(drum,reelKey(loadedAlbum(),true))
 drum.className+=' shuttle routedReel'
 g.canvas.className='ribbonGL transportMesh'
 document.body.append(g.canvas,drum);reelTravel=drum
 document.body.classList.add('windStage')
 const w=winding={g,drum,pos:0},duration=812*motionFactor()
 g.recover=endWinding
 const tick=t=>{
  if(w!==winding)return
  try{
   w.pos=cap(w.pos+Math.min(38,Math.max(0,t-(w.time||t)))/duration);w.time=t
   const travel=ribbonEase((w.pos-(rewind?.46:0))/.54)
   const mix=(a,b)=>a+(b-a)*travel
   const arc=Math.sin(Math.PI*travel)
   const x=mix(centerX(origin),centerX(finish)),y=mix(centerY(origin),centerY(finish))-arc*24
   const width=mix(origin.width,finish.width),height=mix(origin.height,finish.height)
   drum.style.transform='translate3d('+x+'px,'+y+'px,0) perspective(620px) rotateY('+arc*(rewind?-24:24)+'deg) scale('+width/50+','+height/100+') translate(-50%,-50%)'
   const capEnd=drum.querySelector('.capEnd')
   if(capEnd)capEnd.style.backgroundPositionX=(rewind?-1:1)*w.pos*695+'%'
   g.start(innerWidth,innerHeight)
   const p=ribbonEase((rewind?w.pos:1-w.pos)/.55)
   if(p<1)feedStage(g,start,p,x+width*.37,y,height,!rewind)
   g.flush()
   if(w.pos>=1)return endWinding()
   w.tick=requestAnimationFrame(tick)
  }catch(e){console.warn('Film handoff',e);endWinding()}
 }
 w.tick=requestAnimationFrame(tick)
 return true
}

