// One collection, four projections. Horizontal lanes keep only their viewport mounted.
let shelfMode='rack',shelfOrder=-1,shelfPick=null,laneSerial=0,shelfResort,lanesObserver
let laneStep=198,expandedPath="",shelfScaleRAF=0
const rollCollator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'})
function resumeLast(){
 if(files.length){overview=false;showFrames();return}
 if(busy||scanning)return
 resolveChanges(()=>{scanning=true;send({op:'lastSession'})})
}
function initShelf(){
 initLaneMesh()
 const previous=stored('shelf',{})
 const scale=$('rollScale')
 scale.value=stored('shelf.width',({compact:180,spacious:286})[$('density').value]||230)
 scale.oninput=()=>{
  if(!shelfScaleRAF)shelfScaleRAF=requestAnimationFrame(()=>{shelfScaleRAF=0;sizeShelf()})
 }
 scale.onchange=()=>storeLocal('shelf.width',+scale.value)
 shelfMode=$('startupView').value==='last'?previous.mode||'rack':$('startupView').value
 $('albumSort').value=previous.sort||'recent';shelfOrder=previous.order===1?1:-1
 for(const [index,b] of [...$('shelfModes').children].entries()){
  b.setAttribute('aria-label',b.title);b.title+='  Ctrl+'+(index+1)
  b.onclick=()=>setShelfMode(b.dataset.layout)
 }
 const labels=$('listTitles').children
 for(const [i,key] of ['name','capture','recent','count'].entries()){
  const label=labels[i]
  label.dataset.key=key;label.tabIndex=0;label.setAttribute('role','button')
  label.onclick=()=>{
   if($('albumSort').value===key)shelfOrder*=-1
   else{shelfOrder=key==='name'?1:-1;$('albumSort').value=key}
   sortShelf(true)
  }
  label.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();label.click()}}
 }
 $('albumSort').onchange=()=>{shelfOrder=$('albumSort').value==='name'?1:-1;sortShelf(true)}
 $('sortFlip').onclick=()=>{shelfOrder*=-1;sortShelf(true)}
 lanesObserver=new IntersectionObserver(events=>{
  for(const entry of events){
   const lane=entry.target
   lane._visible=entry.isIntersecting
   if(lane._visible)updateLane(lane._roll)
   else {lane._range='';lane._pick=null;lane.firstElementChild.replaceChildren()}
  }
 },{root:$('albumList'),rootMargin:'170px 0px'})
 new ResizeObserver(sizeShelf).observe($('albumList'))
 setShelfMode(shelfMode,false)
}
function shelfRects(){
 const parent=$('albumList'),r=getBox(parent),map=new Map()
 for(const c of parent.children){
  if(c.hidden)continue
  const p=getBox(c)
  if(p.bottom>r.top&&p.top<r.bottom)map.set(c,p)
 }
 return map
}
function animateShelf(before){
 if(reduced()||!before)return
 for(const [card,r] of shelfRects()){
  const a=before.get(card)
  card._flip?.cancel()
  const transform=a?'translate('+(a.x-r.x)+'px,'+(a.y-r.y)+'px)':'translateY(12px)'
  card._flip=card.animate([{transform,opacity:a?.width?1:.4},{transform:'none',opacity:1}],{duration:380*motionFactor(),easing:travelEase})
 }
}
function sizeShelf(){
 const px=+$('rollScale').value,old=laneStep
 laneStep=Math.round(px*.875)
 const page=$('albumPage')
 page.style.setProperty('--caseWidth',px+'px')
 page.style.setProperty('--frameWidth',laneStep+'px')
 page.style.setProperty('--band',Math.round(px/1.69)+'px')
 if(shelfMode!=='lanes')return
 for(const {lane} of rollList){
  if(!lane)continue
  if(old!==laneStep){
   const front=lane.scrollLeft/old
   lane.firstElementChild._count=null
   lane.firstElementChild.style.width=(lane._roll.count||0)*laneStep+'px'
   lane.scrollLeft=front*laneStep
   lane._range=''
  }
  if(lane._visible)updateLane(lane._roll)
 }
}
function selectAlbum(r,anchor){
 if(r.unavailable)return toast('文件夹不可用或存储卡已移除')
 if(r.count===0)return chooseAlbumSource(false,r.name)
 if(overview&&r.unit?.hidden){$('albumFilter').value='';filterAlbums()}
 if(overview&&['rack','lanes'].includes(shelfMode)){if(coil?.r.path===r.path)return closeCoil();return coilFocus(r,anchor)}
 loadAlbum(r,'',anchor)
}
function focusAlbum(r){
 expandedPath=r.path
 const host=$('albumList')
 host.querySelector('.focused')?.classList.remove('focused')
 r.unit.classList.add('focused')
 const rc=getBox(r.unit),box=getBox(host)
 if(rc.top<box.top||rc.bottom>box.bottom)host.scrollTop+=rc.top-box.top-(box.height-rc.height)*.36
 if(shelfMode==='lanes'){
  r.lane._visible=true;updateLane(r)
 }
}
function captureShelf(){
 const host=$('albumList'),bounds=getBox(host),clone=el('div','')
 clone.className='shelfSnapshot';clone.dataset.view=shelfMode;clone.inert=true
 clone.setAttribute('aria-hidden','true')
 const props=getComputedStyle($('albumPage'))
 for(const p of ['--caseWidth','--frameWidth','--band','--cols','--gutter'])clone.style.setProperty(p,props.getPropertyValue(p))
 sizeLayer(clone,bounds)
 const cards=new Map()
 for(const [unit,b] of shelfRects()){
  const copy=unit.cloneNode(true),box=getBox(unit.querySelector('.rollCase'))
  for(const im of copy.querySelectorAll('img'))im.loading='eager'
  copy.querySelector('.lit')?.classList.remove('lit')
  copy.style.position='absolute'
  sizeLayer(copy,{x:b.x-bounds.x,y:b.y-bounds.y,width:b.width,height:b.height})
  clone.append(copy)
  cards.set(unit,{box,copy,offset:unit.lastElementChild.scrollLeft})
 }
 document.body.append(clone)
 if(shelfMode==='lanes')for(const {copy,offset} of cards.values())copy.lastElementChild.scrollLeft=offset
 return {clone,cards,mode:shelfMode}
}
function switchShelfPhoto(before,mode){
 const duration=440*motionFactor(),easing=routeCurve
 const paired=[mode,before.mode].every(k=>k==='rack'||k==='lanes')
 const live=shelfRects()
 for(const [unit] of live){
  const node=unit.querySelector('.rollCase'),prior=before.cards.get(unit),b=getBox(node)
  if(paired&&prior&&prior.box.width&&b.width){
   const {box,copy}=prior
   copy.querySelector('.rollCase').style.visibility='hidden'
   node.animate([{transform:'translate3d('+(box.left-b.left)+'px,'+(box.top-b.top)+'px,0)'},{transform:'none'}],{duration,easing})
   for(const meta of unit.querySelectorAll('.albumCaption,time'))meta.animate([{opacity:0},{opacity:1}],{duration:duration*.8,delay:duration*.23,fill:'backwards',easing})
  }else{
   unit.animate([{opacity:0,translate:'0 9px'},{opacity:1,translate:'0 0'}],{duration:duration*.9,delay:duration*.1,easing,fill:'backwards'})
  }
  if(mode==='lanes'){
   const lane=unit.lastElementChild
   lane._visible=true;updateLane(lane._roll)
   lane.animate([{clipPath:'inset(0 100% 0 0)',opacity:.23},{clipPath:'inset(0 0% 0 0)',opacity:1}],{duration:duration*1.1,delay:duration*.09,easing,fill:'backwards'})
  }
 }
 if(before.mode==='lanes')for(const {copy} of before.cards.values()){
  copy.lastElementChild.animate([{clipPath:'inset(0 0% 0 0)'},{clipPath:'inset(0 100% 0 0)'}],{duration:duration*.85,easing,fill:'forwards'})
 }
 const fade=before.clone.animate([{opacity:1},{opacity:0}],{duration:duration*(paired?.82:.74),easing:'cubic-bezier(.36,.02,.5,1)',fill:'forwards'})
 fade.onfinish=fade.oncancel=()=>before.clone.remove()
}
function setShelfMode(mode,animate=true,focus=null){
 if(!['rack','folders','list','lanes'].includes(mode))mode='rack'
 if(coil)closeCoil(true)
 if(animate&&shelfMode===mode)return
 const host=$('albumList')
 document.querySelectorAll('.shelfSnapshot').forEach(n=>n.remove())
 const before=animate&&!reduced()&&host.clientWidth&&rollList.length?captureShelf():null
 const anchor=focus?.unit||[...shelfRects().keys()][0]
 for(const unit of host.children){
  unit._flip?.cancel()
  if(before&&before.cards.has(unit))unit.getAnimations({subtree:true}).forEach(a=>a.cancel())
 }
 shelfMode=mode;$('albumPage').dataset.view=mode
 $('rollScale').hidden=!['rack','lanes'].includes(mode)
 $('listTitles').hidden=mode!=='list'
 for(const b of $('shelfModes').children)b.setAttribute('aria-pressed',String(b.dataset.layout===mode))
 for(const r of rollList){
  if(!r.lane)continue
  if(mode==='lanes')lanesObserver.observe(r.lane)
  else{lanesObserver.unobserve(r.lane);r.lane._pick=null;r.lane._range='';r.lane._visible=false;r.lane.firstElementChild.replaceChildren()}
 }
 sizeShelf();sortShelf(false)
 if(shelfMode==='lanes'){lanesStart=performance.now();requestLanes(760)}
 if(focus)focusAlbum(focus)
 else if(anchor&&host.scrollTop>1)anchor.scrollIntoView({block:'nearest',behavior:'instant'})
 if(before)switchShelfPhoto(before,mode)
}
function scheduleShelfSort(){
 clearTimeout(shelfResort)
 shelfResort=setTimeout(()=>sortShelf(true),190)
}
function sortShelf(animate=false){
 requestLanes(animate?680:0)
 const key=$('albumSort').value,sign=shelfOrder
 for(const label of $('listTitles').children){
  label.dataset.dir=label.dataset.key===key?(sign===1?'asc':'desc'):''
  label.setAttribute('aria-pressed',String(label.dataset.key===key))
 }
 $('sortFlip').classList.toggle('ascending',sign===1)
 $('sortFlip').title=sign===1?'升序':'降序'
 storeLocal('shelf',{mode:shelfMode,sort:key,order:sign})
 const before=animate?shelfRects():null
 const rows=[...rollList].sort((a,b)=>{
  const fallback=rollCollator.compare(a.name,b.name)
  if(key==='name')return sign*fallback
  const val=r=>key==='capture'?r.dates?.[0]:key==='count'?r.count:r.modified
  const x=val(a),y=val(b)
  if(x==null||y==null)return x==null&&y==null?fallback:x==null?1:-1
  return x===y?fallback:sign*(x<y?-1:1)
 })
 const first=$('albumList')
 let cursor=first.firstElementChild
 for(const [i,r] of rows.entries()){
  if(!r.unit)continue
  if(cursor!==r.unit)first.insertBefore(r.unit,cursor)
  cursor=r.unit.nextElementSibling
  r.card.querySelector('.coverPrint span').textContent=String(i+1).padStart(2,'0')
 }
 populateRail(rows)
 if(animate)animateShelf(before)
}
function renderAlbumList(){
 const host=$('albumList'),pos=host.scrollTop,previous=new Map([...host.children].map(c=>[c.dataset.path,c]))
 lanesObserver?.disconnect()
 txt('albumCount',rollList.length+' 卷')
 const fragment=document.createDocumentFragment()
 for(const r of rollList){
  const unit=r.unit=previous.get(r.path)||el('section','<button class=albumCard><div class=rollCase><div class=coverPrint>'+ic('film')+'<img decoding=async loading=lazy hidden><span></span></div></div><div class=albumCaption><b class=cut translate=no></b><small></small></div><time></time><span class=modified></span></button><div class=lane><div></div></div>')
  unit.className='albumUnit';unit.dataset.path=r.path
  r.card=unit.firstElementChild;r.card.title=r.path;r.card.querySelector('b.cut').textContent=r.name
  r.card.querySelector('.modified').textContent=r.modified?new Date(r.modified/1e6).toLocaleDateString('sv-SE').replaceAll('-','.'):'—'
  r.card.onclick=()=>selectAlbum(r)
  unit.classList.toggle('focused',r.path===expandedPath)
 
  r.lane=unit.lastElementChild
  if(r.lane._roll?.modified!==r.modified||r.lane._roll?.merged!==r.merged)r.lane.firstElementChild.replaceChildren()
  r.lane._roll=r;r.lane._range=''
  bindLane(r.lane)
  paintAlbum(r);fragment.append(unit)
 }
 if(!rollList.length){
  const empty=el('button',ic('plus')+'<span>新建胶卷</span>')
  empty.className='newAlbum';empty.onclick=()=>chooseAlbumSource(true);fragment.append(empty)
 }
 host.replaceChildren(fragment)
 filterAlbums();sortShelf(false);host.scrollTop=pos
 if(shelfMode==='lanes')for(const r of rollList)lanesObserver.observe(r.lane)
}
function filterAlbums(){
 const query=$('albumFilter').value.toLowerCase().trim()
 for(const r of rollList)if(r.unit)r.unit.hidden=!!query&&!r.name.toLowerCase().includes(query)
 $('noAlbums').hidden=!rollList.length||!rollList.every(r=>r.unit?.hidden)
}
function bindLane(lane){
 if(lane._bound)return
 lane._bound=true
 lane.onscroll=()=>{
  if(!lane._raf)lane._raf=requestAnimationFrame(()=>{lane._raf=0;updateLane(lane._roll)})
 }
 lane.addEventListener('wheel',e=>{
  if(Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.ctrlKey||lane.scrollWidth<=lane.clientWidth)return
  if(!e.shiftKey&&$('albumList').scrollHeight>$('albumList').clientHeight)return
  e.preventDefault();lane.scrollLeft+=e.deltaY*(e.deltaMode===1?24:1)
 },{passive:false})
 let start,inertia
 function settle(v,at){
  const from=lane.scrollLeft,duration=480*motionFactor(),distance=v*duration/3
  const tick=now=>{
   if(!lane._visible||shelfMode!=='lanes'||reduced()||Math.abs(v)<.015)return
   const t=cap((now-at)/duration)
   // Cubic Bezier (1/3,1,2/3,1), matching the release velocity.
   lane.scrollLeft=from+distance*(1-(1-t)**3)
   if(t<1)inertia=requestAnimationFrame(tick)
  }
  inertia=requestAnimationFrame(tick)
 }
 lane.addEventListener('wheel',()=>cancelAnimationFrame(inertia),{passive:true})
 lane.onpointerdown=e=>{
  if(e.button!==0||e.pointerType!=='mouse')return
  cancelAnimationFrame(inertia);start={x:e.clientX,offset:lane.scrollLeft,t:performance.now(),v:0};lane._drag=false
 }
 lane.onpointermove=e=>{
  if(!start||!e.buttons)return
  const dx=e.clientX-start.x
  if(!lane._drag&&Math.abs(dx)<5)return
  if(!lane._drag)lane.setPointerCapture(e.pointerId)
  const t=performance.now(),dt=t-start.t,from=lane.scrollLeft
  lane._drag=true;lane.scrollLeft=start.offset-dx
  start.v=.55*start.v+.45*(lane.scrollLeft-from)/Math.max(4,dt);start.t=t
 }
 lane.onpointerup=lane.onpointercancel=e=>{
  const now=performance.now()
  if(e.type==='pointerup'&&start&&lane._drag&&now-start.t<74)settle(cap(start.v,-3,3),now)
  start=null;setTimeout(()=>lane._drag=false,0)
 }
 lane.onclick=e=>{
  if(lane._drag)return
  const mesh=ribbonPools.get('lanes'),r=mesh&&getBox(mesh.canvas)
  const b=(r?.width&&e.detail?mesh.hit(e.clientX-r.left,e.clientY-r.top):null)||e.target.closest('button')
  if(!b||!lane.contains(b))return
  coilFocus(lane._roll,b,+b.dataset.frame)
 }
}
function updateLane(r){
 requestLanes()
 const lane=r?.lane
 if(coil||!lane||!lane._visible||shelfMode!=='lanes'||!lane.isConnected||!overview||lane.hidden)return
 const n=r.count||0,inner=lane.firstElementChild
 if(inner._count!==n){inner._count=n;inner.style.width=n*laneStep+'px'}
 const start=Math.max(0,Math.floor(lane.scrollLeft/laneStep)-3),end=Math.min(n,start+Math.ceil(lane.clientWidth/laneStep)+7)
 if(lane._range===start+':'+end)return
 lane._range=start+':'+end
 const nodes=new Map([...inner.children].map(b=>[+b.dataset.frame,b]))
 for(const [i,b] of nodes)if(i<start||i>=end)b.remove()
 for(let i=start;i<end;i++){
  if(nodes.has(i))continue
  const b=el('button','<img decoding=async hidden><span>'+String(i+1).padStart(3,'0')+'</span>')
  b.dataset.frame=i;b.style.left="calc("+i+" * var(--frameWidth))";inner.append(b)
 }
 const token=lane._token=++laneSerial
 clearTimeout(lane._pending)
 if(end>start)lane._pending=setTimeout(()=>{
  if(!lane._visible||lane._token!==token||shelfMode!=='lanes'||!overview||!lane.isConnected)return
  const needed=[...inner.children].filter(b=>!b.dataset.id||(!b.firstElementChild.hasAttribute('src')&&!b.classList.contains('unavailable'))).map(b=>+b.dataset.frame)
  if(needed.length)send({op:'laneWindow',path:r.path,generation:albumGeneration,token,start:Math.min(...needed),length:Math.max(...needed)-Math.min(...needed)+1})
 },lane._roll.path===expandedPath?0:20)
}
function drawLaneImage(v){
 if(v.generation===albumGeneration&&coilResult(v))return
 if(v.generation!==albumGeneration)return
 const r=rollList.find(x=>x.path===v.laneImage),lane=r?.lane
 if(!lane||lane._token!==v.token)return
 for(const data of v.frames||[v]){
  const b=lane.querySelector('[data-frame="'+data.frame+'"]')
  if(!b)continue
  b.dataset.id=data.key;b.title=data.name;b.setAttribute('aria-label',data.name)
  if(lane._pick===data.frame&&overview&&shelfMode==='lanes'){
   lane._pick=null;b.classList.remove('pendingFrame');loadAlbum(r,data.key,b)
  }
  const im=b.firstElementChild
  if(data.available){
   const url='/'+data.key+'-hd.jpg'
   if(im.getAttribute('src')===url)continue
   b.classList.remove('unavailable')
   im.onload=()=>{
    im.hidden=false
    if(!reduced())im.animate([{opacity:0},{opacity:1}],{duration:142*motionFactor(),easing:travelEase})
   }
   im.src=url
  }else if(data.failed)b.classList.add('unavailable')
 }
}
// Sidebar widths change once. Animate only the visible children into their final slots.
function syncRail(){
 const compact=$('gridview').classList.contains('compact')
 $('sourceRail').inert=compact
 for(const b of document.querySelectorAll('.railButton,#railToggle')){
  b.setAttribute('aria-expanded',String(!compact));b.setAttribute('aria-controls','sourceRail')
 }
}
function toggleRail(open=$('gridview').classList.contains('compact')){
 const view=$('gridview'),rail=$('sourceRail')
 if(open===!view.classList.contains('compact'))return
 const animate=!view.hidden&&!reduced()
 const slots=()=>overview?shelfRects():new Map(visibleFrames('grid').map(f=>[f.node,f.r]))
 const heads=()=>overview?document.querySelectorAll('.albumHeading>button:first-child,.albumHeading h2,#albumCount,#listTitles'):document.querySelectorAll('.rollTitle>button:first-child,.rollTitle>div:first-of-type,#search')
 const before=animate?slots():null
 const header=animate?[...heads()].map(b=>[b,getBox(b)]):[]
 const left=getBox(rail).left-getBox(view).left
 const start=getComputedStyle(rail).opacity
 rail._opening?.cancel()
 view.classList.toggle('compact',!open);syncRail();deferPreferences()
 if(!animate)return
 const duration=410*motionFactor(),easing='cubic-bezier(.27,.75,.19,1)'
 const x=open?0:-rail.offsetWidth
 rail._opening=rail.animate([{transform:'translate3d('+left+'px,0,0)',opacity:start,visibility:'visible'},{transform:'translate3d('+x+'px,0,0)',opacity:open?1:0,visibility:'visible'}],{duration,easing})
 const after=slots()
 for(const [b] of header)after.set(b,getBox(b))
 for(const [b,box] of header)before.set(b,box)
 for(const [node] of after)node._opening?.cancel()
 for(const [node,r] of after){
  if(!r.width)continue
  const p=before.get(node)
  const dx=p?p.left-r.left:open?-18:18,dy=p?p.top-r.top:0
  const ratio=p?.width&&p.height?Math.min(1.35,Math.max(.7,p.width/r.width)):1
  const transform='translate3d('+dx+'px,'+dy+'px,0) scale('+ratio+')'
  node._opening=node.animate([{transformOrigin:'0 0',transform,opacity:p?1:0},{transformOrigin:'0 0',transform:'none',opacity:1}],{duration,easing})
 }
}
function foldRolls(open,save=true){
 const shell=$('rollTree')
 shell.classList.toggle('expanded',open)
 $('branchToggle').setAttribute('aria-expanded',String(open))
 $('railAlbums').inert=!open
 if(save)storeLocal('treeOpen',open)
}
function updateRailAlbum(r){
 const item=r.railButton
 if(!item)return
 const pic=item.querySelector('img'),key=r.count===0?'':stored('cover.'+r.path)||r.cover
 if(key&&pic.dataset.key!==key){pic.src='/'+(r._coverUrl||key+'-hd.jpg');pic.dataset.key=key}
 attachCassette(item.firstElementChild,reelKey(r),'railCore')
 const cover=stockMeta[r.stockLook?.params?.film]
 item.firstElementChild.style.setProperty('--swatch',cover?'#'+cover[4]:'transparent')
 pic.hidden=!key
 item.querySelector('small').textContent=r.count??''
 item.classList.toggle('on',!overview&&albumPath(r.path)===albumPath(currentFolder))
}
function populateRail(rows){
 const host=$('railAlbums'),nodes=new Map([...host.children].map(c=>[c.dataset.path,c]))
 $('branchToggle').hidden=!rows.length
 let cursor=host.firstElementChild
 for(const r of rows){
  const button=r.railButton=nodes.get(r.path)||el('button','<span class=railThumb>'+ic('film')+'<img decoding=async loading=lazy hidden alt=""></span><span class=cut translate=no></span><small></small>')
  button.dataset.path=r.path;button.title=r.name;button.children[1].textContent=r.name
  button.onclick=()=>{
   if(!overview&&loadedAlbum()===r)return albumHome()
   selectAlbum(r,button.firstElementChild)
  }
  updateRailAlbum(r)
  if(cursor!==button)host.insertBefore(button,cursor)
  cursor=button.nextElementSibling
 }
 while(cursor){const n=cursor;cursor=cursor.nextElementSibling;n.remove()}
}
function initRollMotion(){
 syncRail();foldRolls(stored('treeOpen',true),false)
 const setSpeed=()=>document.body.style.setProperty('--motionRatio',motionFactor())
 setSpeed();$('motionSpeed').addEventListener('change',setSpeed)
 const targets='#transportRoll,.lane button,#railAlbums button,#rollTreeHead button,#sourceRail #devices button,#sourceRail #directories button,#sourceRail #lastSession,#sourceRail #browseLoose,.albumCard,.stockCard'
 let frame=0,last,px,py,hovered
 const clear=()=>{
  if(hovered){
   hovered.classList.remove('lit')
   for(const name of ['--mx','--my','--spotX','--spotY','--pitch','--yaw'])hovered.style.removeProperty(name)
  }
  hovered=null
 }
 const move=()=>{
  frame=0
  if(hovered!==last)clear()
  if(!last||!last.isConnected)return
  const rect=last.getBoundingClientRect()
  if(!rect.width||!rect.height)return
  const x=cap((px-rect.left)/rect.width),y=cap((py-rect.top)/rect.height)
  const large=last.matches('.albumCard,.stockCard,.lane button'),row=last.matches('[data-view=list] .albumCard')
  hovered=last
  const css=last.style
  css.setProperty('--spotX',x*100+'%');css.setProperty('--spotY',y*100+'%')
  if(!reduced()){
   css.setProperty('--mx',((x-.5)*(large?6:0)).toFixed(2)+'px')
   css.setProperty('--my',((y-.5)*(large?4.8:0)).toFixed(2)+'px')
   css.setProperty('--pitch',((.5-y)*(row?5:large?11:7)).toFixed(2)+'deg')
   css.setProperty('--yaw',((x-.5)*(row?1.8:large?14:6)).toFixed(2)+'deg')
  }
  last.classList.add('lit')
 }
 const leave=()=>{last=null;cancelAnimationFrame(frame);frame=0;clear()}
 document.addEventListener('pointermove',ev=>{
  if(ev.pointerType!=='mouse'||ev.buttons||!ev.target.closest('#sourceRail,#albumPage,#filmRack,#transportRoll')){
   if(hovered||last)leave()
   return
  }
  last=ev.target.closest(targets);px=ev.clientX;py=ev.clientY
  if(!frame&&(last||hovered))frame=requestAnimationFrame(move)
 },{passive:true})
 document.addEventListener('scroll',leave,{capture:true,passive:true})
 document.addEventListener('pointerdown',leave,true)
 document.documentElement.addEventListener('pointerleave',leave)
 window.addEventListener('blur',leave)
}
