// A card is one print surface. Only the two gutters can receive pointer events.
const deckKeys=new Set()
function fanRows(rows,i,fan){
 const sides=[[],[]],used=new Set([id])
 const depth=Number($('fanCount').value)||7
 const count=Math.min(rows.length-1,fan?(room==='output'?depth*2:depth):2)
 for(let step=1;i>=0&&step<rows.length&&used.size<=count;step++){
  for(const hand of [1,0]){
   const f=adjacent(rows,i,step*(hand?1:-1))
   if(f&&!used.has(f.id)&&used.size<=count){
    sides[hand].push(f);used.add(f.id)
   }
  }
  if(!fan)break
 }
 // A linear roll can start or end at the selected frame. Fill both gutters
 // without wrapping the actual keyboard sequence or duplicating a photograph.
 if(fan&&Math.abs(sides[1].length-sides[0].length)>1){
  const fuller=+(sides[1].length>sides[0].length),a=sides[fuller],b=sides[1-fuller]
  while(a.length>b.length+1)b.push(a.pop())
 }
 return sides
}
function wingFor(key){
 const host=$('wingStage')
 if(!host||host.hidden)return
 return [...host.querySelectorAll('.fanCard')].find(n=>!n.hidden&&n.dataset.key===key)
}
function deckSheet(f,ratio){
 if(barePrint&&!contactMode){const W=ratio*100,H=100;return {W,H,left:0,top:0,iw:W,ih:H,cw:W,ch:H,x:50,y:50,win:null}}
 const paper=+$('paper').value,win=catalog[paper].window
 const landscape=!win&&($('direction').value==='auto'?ratio>1:$('direction').value==='wide')
 const [W,H]=landscape?[...papers[paper]].reverse():papers[paper],m=win?0:+$('edge').value
 const iw=win?win[0]:W-2*m,ih=win?win[1]:H-2*m
 const {x,y,zoom}=positionFor(f.id),cover=$('coverageMode').value==='fill'
 const ch=(cover?Math.max(iw/ratio,ih):Math.min(iw/ratio,ih))*zoom,cw=ch*ratio
 return {W,H,left:(W-iw)/2,top:win?5:m,iw,ih,cw,ch,x,y,win,paper}
}
function paintDeck(n,f,src,sheet,changing,limit){
 const key=JSON.stringify([f.id,f._proof,sheet,limit,room,f.d.printFX])
 if(key===n._paint&&src===n._raw)return
 const prev=n.firstElementChild
 n._paint=key;n._raw=src
 if(!usable(src)){n._source=null;n.replaceChildren();return}
 const c=document.createElement('canvas'),W=sheet?.W||src.naturalWidth||src.width,H=sheet?.H||src.naturalHeight||src.height
 const k=Math.min(sheet?Infinity:1,limit/Math.max(W,H))
 c.width=Math.max(1,Math.round(W*k));c.height=Math.max(1,Math.round(H*k))
 const ctx=c.getContext('2d',{colorSpace:sheet?'srgb':'display-p3'});ctx.imageSmoothingQuality='high'
 if(sheet){
  const {left,top,iw,ih,cw,ch,x,y}=sheet
  ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
  ctx.scale(k,k);ctx.beginPath();ctx.rect(left,top,iw,ih);ctx.clip()
  ctx.drawImage(src,left+(iw-cw)*(cw>iw?x/100:.5),top+(ih-ch)*(ch>ih?y/100:.5),cw,ch)
 }else ctx.drawImage(src,0,0,c.width,c.height)
 if(room==='print'||room==='output')dressPrint(ctx,f.d.printFX,sheet?visibleImageRect(sheet):[0,0,c.width,c.height])
 n._source=c;n.replaceChildren(c)
 if(changing&&prev&&!reduced()&&Math.abs(aspect(prev)-aspect(c))<.005){
  n.append(prev)
  const a=prev.animate([{opacity:1},{opacity:0}],{duration:245*motionFactor(),easing:travelEase})
  a.onfinish=()=>prev.remove()
 }
}
function deckButton(half,j,side){
 if(half.children[j])return half.children[j]
 const n=document.createElement('button')
 n.type='button';n.hidden=true;n.className='fanCard'
 if(!j)n.id=side<0?'wingPrev':'wingNext'
 n.onclick=()=>{
  const f=recordsById.get(n.dataset.key)
  if(!f)return
  stepDirection=side
  try{pageSelect(f)}finally{stepDirection=0}
 }
 half.append(n);return n
}
function retireCard(n){
 if(!n.dataset.key)return
 n._sweep?.cancel()
 n.removeAttribute('data-key');n.inert=true
 const hide=()=>{n.hidden=true;n.replaceChildren();n._source=n._raw=n._paint=null;n._retire=null}
 if(reduced()){hide();return}
 n._retire=n.animate([{opacity:1,translate:'0 0'},{opacity:0,translate:(n._side*-n._exposure)+'px 0'}],{duration:310*motionFactor(),easing:routeCurve})
 n._retire.onfinish=hide
}
function syncWings(){
 const host=$('wingStage'),local=room==='roll',paper=sheetVisible(),fan=room==='output'||room==='print'
 if(!host||document.body.classList.contains('delivering'))return
 const none=!$('showSides').checked||!id||overview||sequence.length<2||paper&&contactMode||(!local&&!paper&&!resetView&&!atRest())
 const raised=room==='output'&&id&&!overview&&!(paper&&contactMode)
 const bounds=(!none||raised)&&getBox(viewHost())
 let main=(!none||raised)&&focusBox(false,paper)?.box
 if(paper&&main&&$('pageCanvas')._spread?.playState==='running'){
  const page=$('pageCanvas')
  main={x:bounds.x+page.offsetLeft,y:bounds.y+page.offsetTop,width:page.offsetWidth,height:page.offsetHeight}
 }
 deckKeys.clear();warmSurfaces()
 const lift=$('printLift')
 lift.hidden=!main?.width||room!=='output'||!!contactMode&&paper
 if(!lift.hidden)sizeLayer(lift,main)
 if(none||!bounds?.width||!main?.width){host.hidden=true;return}
 const rows=local?gridRows:sequence,sides=fanRows(rows,rows.indexOf(active()),fan)
 const mode=room+(paper?'Sheet':''),changing=host.dataset.mode!==mode&&!host.hidden
 host.hidden=false;host.dataset.mode=mode
 if(local){
  const rail=getBox($('contactInfo'))
  host.style.clipPath='inset('+Math.max(0,rail.top-bounds.top)+'px 0 '+Math.max(0,bounds.bottom-rail.bottom)+'px 0)'
 }else if(room==='output'){
  const pad=document.body.classList.contains('mountedPrint')?Math.min(main.width,main.height)*.085:0
  const l=main.x-bounds.left-pad,t=main.y-bounds.top-pad,r=l+main.width+pad*2,b=t+main.height+pad*2
  const gap=[[l,t],[l,b],[r,b],[r,t],[l,t]].map(([x,y])=>x+'px '+y+'px').join(',')
  host.style.clipPath='polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,'+gap+')'
 }else host.style.clipPath=''
 sizeLayer(host,bounds);host.classList.toggle('paperWings',paper)
 let need=false
 for(const hand of [0,1]){
  const side=hand?1:-1,space=Math.max(0,hand?bounds.right-main.x-main.width:main.x-bounds.left)
  const free=room==='edit'?Math.min(space,Math.max(24,Math.min(43,bounds.width*.035))):space
  const half=host.children[hand]||document.createElement('div')
  if(!half.parentNode){half.className='fanHalf';host.append(half)}
  half.style.overflow=room==='output'?'visible':''
  const base=hand?bounds.width-free:0
  sizeLayer(half,{x:base,y:0,width:free,height:bounds.height})
  const frames=free>11?sides[hand]:[],count=frames.length
  alignDeck(half,frames,side)
  const reach=Math.min(free-(local?3:10),main.width*(fan?.86:.40),bounds.height*.50)
  for(const [j,f] of frames.entries()){
   const n=deckButton(half,j,side),fresh=!n.dataset.key
   if(n._retire){n._retire.onfinish=null;n._retire.cancel();n._retire=null}
   n.inert=false;n.hidden=false;
   n.classList.toggle('returnSlot',flight?.type==='swap'&&flight.leaving===f.id&&!!flight.out)
   n.dataset.key=f.id;n.title=f.name;n.setAttribute('aria-label',f.name)
   deckKeys.add(f.id);prepareFrame(f)
   if(!f.thumb&&(!f._sent||performance.now()-f._sent>8000))need=true
   const src=preparedPhoto(f),ratio=aspect(src)||f.w/f.h||1.5
   const sheet=paper?deckSheet(f,ratio):null
   paintDeck(n,f,src,sheet,changing,j===0?(fan?2304:1536):1280)
   n._file=f.id
   const t=count===1?0:j/(count-1),a=sheet?sheet.W/sheet.H:ratio
   const h=Math.min(main.height*(room==='output'?.98:fan?.84:.82),bounds.height*.78,bounds.width*.74/a)*(1-.073*t)
   const w=h*a
   const spread=room==='output',arc=(j+1)/count
   const maxTurn=Math.min(14,Math.atan2(reach*.54,h)*180/Math.PI)
   const turn=side*(spread?arc*(count===1?32:59):fan?(count===1?.46:.17+.83*t)*maxTurn:0)
   const yaw=side*(spread?4:fan?8+8*t:room==='edit'?-5:16),pitch=fan?-3:0
   const expose=room==='edit'?free-2:Math.min(w*.91,reach*(fan?(count===1?.76:.34+.46*t):.82))
   const lens=Math.max(860,w*2.7),rad=Math.PI/180
   const edge=w*.5*Math.cos(yaw*rad)*Math.cos(turn*rad)/(1+w*.5*Math.abs(Math.sin(yaw*rad))/lens)
   // The card lives beyond the canvas edge. Its projected inner edge is
   // the exposed width, so the travelling picture and the parked one coincide.
   const radius=Math.max(main.width*.38,(bounds.width*.54-w*.5*Math.cos(59*rad))/Math.sin(59*rad)-h*.5)
   const x=spread?centerX(main)-bounds.left-base+radius*Math.sin(turn*rad):room==='edit'?(hand?free:0)+side*(edge-expose):(hand?0:free)+side*(expose-edge)
   const y=centerY(main)-bounds.top+(spread?radius*(1-Math.cos(turn*rad))*.46+Math.min(bounds.height*.19,h*.34)*arc:fan?(t-.25)*Math.min(28,h*.055):4)
   const tilt='perspective('+lens+'px) rotateZ('+turn+'deg) rotateY('+yaw+'deg) rotateX('+pitch+'deg)'
   n._side=side;n._exposure=expose
   const previous=n._deck
   n._deck={...rectAt(bounds.left+base+x,bounds.top+y,w,h),tilt}
   const target='translate3d('+(x-w/2)+'px,'+(y-h/2)+'px,0) '+tilt
   const old=previous?'translate3d('+(centerX(previous)-bounds.left-base-w/2)+'px,'+(centerY(previous)-bounds.top-h/2)+'px,0) '+previous.tilt+' scale('+Math.min(previous.width/w,previous.height/h)+')':n.style.transform
   if(fresh||changing||n._target!==target){
    const from=fresh||changing&&(local||n._local)?'translate3d('+(x-w/2-side*expose)+'px,'+(y-h/2+8)+'px,0) perspective('+lens+'px) rotateZ(0deg) rotateY('+(side*20)+'deg) rotateX(0deg)':old
    if(room==='edit'&&n.classList.contains('returnSlot')){
     n._sweep?.cancel();n._sweep=null
    }else if(!reduced()&&(fresh||changing||n._count!==count||flight?.type==='swap')&&from){
     const prior=n._sweep&&n._sweep.playState==='running'?getComputedStyle(n).transform:from
     n._sweep?.cancel()
     n._sweep=n.animate([{transform:prior,opacity:fresh?0:1},{transform:target,opacity:1}],{duration:(spread?640:fresh?465:520)*motionFactor(),delay:Math.min(120,19*j)*motionFactor(),fill:'backwards',easing:'cubic-bezier(.24,.76,.19,1)'})
    }
    n.style.transform=target;n._target=target;n._count=count
   }
   n._local=local
   n.style.width=w+'px';n.style.height=h+'px';n.style.zIndex=20-j
   n.style.setProperty('--light',String(spread?(count===1?.7:.06+.82*Math.pow(1-t,1.48)):(fan?.87:.78)-t*.18))
  }
 }
 if(need&&files.length>144)requestFilmThumbs()
}
