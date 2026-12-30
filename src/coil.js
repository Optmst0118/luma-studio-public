// A single open roll is a temporary projection of its shelf. The shelf remains mounted.
let coil=null
function coilFocus(r,anchor,at=0){
 if(pendingCoil){pendingCoil.stopped=true;pendingCoil.node.remove();pendingCoil=null}
 if(r.unavailable||r.count===0)return selectAlbum(r,anchor)
 if(coil)closeCoil(true)
 const node=el('section','<div class="coilTitle"><button aria-label="收卷" title="收卷 · Esc">'+ic('arrow-left')+'</button><b translate=no></b><small></small></div><div class="coilWell" tabindex=0><div class="coilTrack"><div class="coilReel"></div></div></div>')
 node.className='coilScene';node.setAttribute('role','region');node.setAttribute('aria-label',r.name)
 const well=node.lastElementChild,track=well.firstElementChild,core=track.firstElementChild
 const origin=anchor||r.card,source=getBox(origin.closest('.albumUnit,.railThumb')?.querySelector('.cartridge')||origin)
 const home=$('albumPage'),entry=coil={node,r,well,track,core,at,focus:origin,rail:!!origin.closest('.railThumb'),top:$('albumList').scrollTop,scroll:r.lane?.scrollLeft||0,cache:new Map(),rows:new Map(),first:true}
 node.querySelector('b').textContent=r.name
 node.querySelector('button').onclick=()=>closeCoil()
 dressCassette(core,reelKey(r))
 core.setAttribute('role','button');core.tabIndex=0;core.title='收卷 · Esc'
 core.setAttribute('aria-label','收卷')
 core.onclick=e=>{e.stopPropagation();closeCoil()}
 core.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();core.click()}}
 for(const child of home.children)child.inert=true
 home.append(node);home.classList.add('isolating')
 const preview=r.card.querySelector('.coverPrint img')
 if(usable(preview))entry.cover=preview.src
 // Carry the already decoded negatives into the new track immediately.
 for(const b of r.lane?.querySelectorAll('button[data-id]')||[]){
  if(usable(b.firstElementChild))entry.cache.set(+b.dataset.frame,{frame:+b.dataset.frame,key:b.dataset.id,name:b.title,available:true})
 }
 entry.observer=new ResizeObserver(()=>layoutCoil(entry))
 entry.observer.observe(well)
 well.onscroll=()=>{if(!entry.raf)entry.raf=requestAnimationFrame(()=>{entry.raf=0;fillCoil(entry);drawRibbon(entry)})}
 well.onpointermove=e=>{
  const line=e.target.closest('.coilRow')
  if(entry.hover!==line){entry.hover?.style.removeProperty('transform');entry.hover=line}
  if(!line||reduced())return
  const b=getBox(line),x=cap((e.clientX-b.left)/b.width),y=cap((e.clientY-b.top)/b.height)
  line.style.transform='perspective(1200px) rotateY('+((x-.5)*-8)+'deg) rotateX('+((y-.5)*8)+'deg) translateZ(7px)'
  line.style.setProperty('--beam',Math.round(100*x)+'%')
 }
 well.onpointerleave=()=>entry.hover?.style.removeProperty('transform')
 well.onkeydown=e=>{
  const i=Number(e.target.closest('[data-n]')?.dataset.n??at)
  if(!entry.r.count)return
  const {cols,lines,pitch,topInset}=entry,row=Math.floor(i/cols)
  const col=row%2?cols-1-i%cols:i%cols
  const dx={ArrowLeft:-1,ArrowRight:1}[e.key],dy={ArrowUp:-1,ArrowDown:1}[e.key]
  if(dx==null&&dy==null&&!['Home','End'].includes(e.key))return
  e.preventDefault()
  const y=cap(row+(dy||0),0,lines-1),x=cap(col+(dx||0),0,cols-1)
  const n=e.key==='Home'?0:e.key==='End'?entry.r.count-1:Math.min(entry.r.count-1,y*cols+(y%2?cols-1-x:x))
  const top=topInset+Math.floor(n/cols)*pitch
  if(top<well.scrollTop||top+entry.height>well.scrollTop+well.clientHeight)
   well.scrollTop=top-well.clientHeight/2+pitch/2
  fillCoil(entry);entry.track.querySelector('[data-n="'+n+'"]')?.focus({preventScroll:true})
 }
 attachRibbon(entry);layoutCoil(entry);well.focus({preventScroll:true})
 if(!reduced()){
  if(!entry.rail)flyCassette(source,core,true,true)
  else animateCut(core,[{opacity:0},{opacity:1}],220)
  animateCut(node.firstElementChild,[{opacity:0,translate:'0 10px'},{opacity:1,translate:'0 0'}],360)
 }
}
function layoutCoil(c=coil){
 if(!c||coil!==c||c.closing)return
 const {r,well,track}=c,n=r.count||1
 const width=Math.max(136,well.clientWidth-(c.mesh?Math.min(228,well.clientWidth*.27):128))
 const cols=Math.max(1,Math.min(n,Math.floor(width/Math.max(104,+$('rollScale').value*.66))))
 const step=Math.min(232,width/cols),height=Math.round(step*.74),lines=Math.ceil(n/cols)
 const pitch=height+Math.max(24,Math.round(height*(c.mesh?.45:.19)))
 const topInset=Math.max(c.mesh?height*.39:28,(well.clientHeight-(lines*pitch-(pitch-height)))/2)
 c.node.querySelector('small').textContent=r.count==null?'···':r.count+' 帧'
 const sig=[cols,step,height,lines,topInset,r.count,albumGeneration].join(':')
 if(sig===c.sig)return
 if(c.generation!=null&&c.generation!==albumGeneration)c.cache.clear()
 c.generation=albumGeneration;c.sig=sig;c.range=null
 Object.assign(c,{step,cols,height,lines,pitch,topInset})
 track.style.cssText='width:'+step*cols+'px;height:'+(lines*pitch+topInset*2-(pitch-height))+'px;--slot:'+step+'px;--rh:'+height+'px;--gap:'+(pitch-height)+'px'
 c.core.style.top=topInset+'px'
 for(const line of c.rows.values())line.remove()
 c.rows.clear()
 if(c.first&&c.at)well.scrollTop=topInset+Math.floor(c.at/cols)*pitch+height/2-well.clientHeight/2
 fillCoil(c);drawRibbon(c)
 if(r.count!=null)c.first=false
}
function fillCoil(c){
 if(coil!==c)return
 const {well,track,topInset,pitch,cols,lines,r,rows}=c
 const top=Math.max(0,Math.floor((well.scrollTop-topInset)/pitch)-1)
 const bottom=Math.min(lines,Math.ceil((well.scrollTop+well.clientHeight*(c.mesh?1.76:1)-topInset)/pitch)+1)
 const range=[top,bottom].join('-')
 if(c.range===range)return
 c.range=range
 for(const [i,line] of rows)if(i<top||i>=bottom){line.remove();rows.delete(i)}
 let delay=0
 for(let row=top;row<bottom;row++){
  if(rows.has(row))continue
  const line=document.createElement('div')
  line.className='coilRow'+(row%2?' reverse':'')+(row===lines-1?' final':'')
  line.style.top=topInset+row*pitch+'px';line.style.width=Math.min(cols,(r.count||1)-row*cols)*c.step+'px'
  for(let i=row*cols;i<Math.min(r.count||1,(row+1)*cols);i++){
   const b=el('button','<img decoding="async" hidden alt=""><span>'+String(i+1).padStart(3,'0')+'</span>')
   b.dataset.n=i;b.setAttribute('aria-label',String(i+1))
   b.onclick=()=>{
    if(!b.dataset.key){c.pending=i;b.classList.add('pendingFrame');return}
    loadAlbum(r,b.dataset.key,b)
   }
   line.append(b)
   if(c.cache.has(i))coatFrame(c,b,c.cache.get(i))
   else if(!i&&c.cover){b.firstElementChild.onload=()=>drawRibbon(c);b.firstElementChild.src=c.cover;b.firstElementChild.hidden=false}
  }
  if(row<lines-1){
   const bend=document.createElement('i')
   bend.className='coilBend'
   bend.innerHTML='<svg viewBox="0 0 44 220" preserveAspectRatio="none" aria-hidden="true"><path d="M0 5 C49 5 49 215 0 215" stroke="#181411" stroke-width="4" fill="none" stroke-dasharray="7 6" opacity=".8"/><path d="M0 94 C23 94 23 126 0 126" stroke="#191512" stroke-width="3.8" fill="none" stroke-dasharray="6 5"/><path d="M0 1 C54 1 54 219 0 219" stroke="#ffe0ad" stroke-width=".7" fill="none" opacity=".45"/></svg>'
   line.append(bend)
  }
  track.append(line);rows.set(row,line)
  if(!c.mesh&&c.first&&!reduced()){
   const origin=row%2?'100%':'0%'
   line.style.transformOrigin=origin+' center'
   const a=animateCut(line,[{clipPath:row%2?'inset(0 0 0 100%)':'inset(0 100% 0 0)',transform:'perspective(1200px) rotateY('+(row%2?-21:21)+'deg)'},{clipPath:'inset(-32px -60px)',transform:'perspective(1200px) rotateY(0deg)'}],460,90+delay)
   if(a)a.onfinish=()=>line.style.removeProperty('transform-origin')
   delay+=Math.max(38,Math.min(124,345/(bottom-top)))
  }
 }
 if(!r.count)return
 c.token=++laneSerial
 for(let start=top*cols;start<Math.min(r.count,bottom*cols);start+=120){
  const length=Math.min(120,r.count-start,bottom*cols-start)
  send({op:'laneWindow',generation:albumGeneration,token:c.token,path:r.path,start,length,focusFrame:c.at})
 }
}
function coatFrame(c,b,f){
 if(!b||!f)return
 b.dataset.key=f.key;b.title=f.name;b.setAttribute('aria-label',f.name)
 const pic=b.firstElementChild
 if(f.available&&!pic.hasAttribute('data-loaded')){
  pic.dataset.loaded='1'
  pic.onload=()=>{pic.hidden=false;if(c.mesh){drawRibbon(c);return}animateCut(pic,[{opacity:.54},{opacity:1}],160)}
  pic.onerror=()=>{delete pic.dataset.loaded;pic.hidden=true}
  pic.src='/'+f.key+'-hd.jpg'
 }
 if(c.pending===f.frame&&coil===c){c.pending=null;b.click()}
}
function coilResult(v){
 const c=coil
 if(!c||c.r.path!==v.laneImage||c.token!==v.token)return false
 for(const f of v.frames||[v]){
  c.cache.set(f.frame,f)
  const row=c.rows.get(Math.floor(f.frame/c.cols))
  coatFrame(c,row?.children[f.frame%c.cols],f)
 }
 return true
}
function closeCoil(now=false,rolled=false){
 const c=coil;if(!c)return
 if(c.mesh&&!now&&!rolled&&!reduced()){
  if(c.closing)return
  c.closing=performance.now();c.fromProgress=c.progress;c.remaining=0;c.opening=false;c.pointer.target=0
  windCassette(c.core,-1);drawRibbon(c);return
 }
 c.stopped=true;cancelAnimationFrame(c.tick)
 if(c.mesh)c.mesh.recover=null
 coil=null;c.observer.disconnect();cancelAnimationFrame(c.raf)
 const host=$('albumPage'),target=c.r.card?.querySelector('.albumSleeve')
 host.classList.remove('isolating')
 for(const child of host.children)child.inert=false
 c.node.inert=true
 $('albumList').scrollTop=c.top
 if(c.r.lane)c.r.lane.scrollLeft=c.scroll
 if(shelfMode==='lanes')requestLanes(440)
 if(shelfMode==='lanes')for(const r of rollList)if(r.lane?._visible){r.lane._range='';updateLane(r)}
 if(now||reduced()){c.node.remove();return}
 c.focus?.focus({preventScroll:true})
 if(!c.rail)flyCassette(getBox(c.core),target,false,true)
 c.core.style.opacity=0
 let j=0
 if(!c.mesh)for(const line of [...c.rows.values()].reverse())animateCut(line,[{clipPath:'inset(-32px -60px)'},{clipPath:line.classList.contains('reverse')?'inset(0 0 0 100%)':'inset(0 100% 0 0)'}],255,Math.min(120,j++*38))
 const a=animateCut(c.node,[{opacity:1},{opacity:0}],365)
 if(a)a.onfinish=a.oncancel=()=>c.node.remove();else c.node.remove()
}
function joiningFilm(g,roll){
 const n=roll?.count||0,tail=g.tail,film=tail.firstChild
 const width=Math.min(Math.max(78,innerWidth-getBox(g.button).right-g.width-86),Math.max(66,n*64+8),innerWidth*.46)
 film.style.width=width+'px';g.joinWidth=width
 film.replaceChildren()
 const core=el('div','');core.className='joinCore';dressCassette(core,reelKey(roll));tail.append(core)
 windCassette(core)
 const count=Math.max(1,Math.min(n,Math.ceil(width)))
 film.style.gap=count>24?'0px':'2px'
 for(let i=0;i<count;i++){
  const cell=el('i','')
  if(roll?.cover&&i===0)cell.innerHTML='<img src="/'+roll.cover+'-hd.jpg" alt="">'
  film.append(cell)
 }
 if(!n)return
 g.tailToken=++laneSerial
 g.tailWait=setTimeout(()=>{
  if(!tail.isConnected)return
  send({op:'joinWindow',path:roll.path,token:g.tailToken,generation:albumGeneration,columns:count})
 },65)
}
function joinResult(v){
 const g=cutGesture||dockingCut
 if(!g||g.tailToken!==v.token||!g.tail?.isConnected)return
 for(const [i,key] of v.joinFrames){
  const cell=g.tail.firstChild.children[i]
  if(!cell)continue
  const pic=new Image();pic.decoding='async'
  pic.onload=()=>{if(cell.isConnected){cell.replaceChildren(pic);loomFrame(g);animateCut(pic,[{opacity:.2},{opacity:1}],130)}}
  pic.src='/'+key+'-hd.jpg'
 }
}


let pendingCoil=null
function dissolveCoil(){
 const open=coil,{node,well}=coil,r=getBox(node),saved=well.scrollTop
 closeCoil(true)
 if(reduced())return
 pendingCoil=open
 node.classList.add('coilGhost');sizeLayer(node,r);document.body.append(node)
 // Reparenting a scroll container can reset its position in WebView2.
 well.onscroll=well.onpointermove=null;well.scrollTop=saved
 const finish=()=>{
  if(!node.isConnected)return
  open.stopped=true
  if(pendingCoil===open){pendingCoil=null;open.handoff?.()}
  open.core.style.opacity='0'
  const a=animateCut(node,[{opacity:1,translate:'0 0'},{opacity:0,translate:'0 -9px'}],250)
  if(a)a.onfinish=a.oncancel=()=>node.remove();else node.remove()
 }
 requestAnimationFrame(()=>{
  const key=id,deadline=performance.now()+1650
  const handoff=()=>{
   if(!node.isConnected)return
   const c=$('rollCanvas'),thumb=$('rollPreview')
   const ready=(!c.hidden&&c.dataset.photo===key&&usable(c))||
    (thumb.dataset.key===key&&usable(thumb))||usable($('grid').querySelector('.tile.sel img[src]'))
   if(ready||room!=='roll'||key!==id||overview||performance.now()>=deadline){
    if(open.mesh&&room==='roll'&&key===id&&!overview&&pendingCoil===open&&open.mesh.canvas.parentNode===node){
     open.stopped=false;open.tick=0;open.remaining=0;open.opening=false;open.closing=performance.now()
     open.pointer.target=0;open.fromProgress=open.progress;open.foldDone=finish
     windCassette(open.core,-1);drawRibbon(open)
    }else requestAnimationFrame(finish)
    return
   }
   requestAnimationFrame(handoff)
  }
  handoff()
 })
}
