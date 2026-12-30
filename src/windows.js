// Maintain the film's logical order independently of its two visible windows.
let gridRows=[],windowTick=0
function filmMetrics(parent){
 const vertical=parent.id==='grid'
 if(!vertical)return {cols:1,x:14,y:14,dx:113,dy:0,w:107,h:Math.max(1,parent.clientHeight-29)}
 const target=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--thumb'))||206
 const width=Math.max(1,parent.clientWidth-32),cols=Math.max(1,Math.floor((width+5)/(target+5))),w=(width-(cols-1)*5)/cols
 return {x:16,y:16,cols,dx:w+5,dy:target*1.16+12,w,h:target*1.16}
}
function filmViewport(parent,force=false){
 const rows=parent._rows
 if(!parent._windowed||!rows?.length||!parent.clientWidth||!parent.clientHeight)return
 const vertical=parent.id==='grid',key=vertical?'grid':'strip',m=filmMetrics(parent)
 const lead=vertical?Math.floor(parent.scrollTop/m.dy):Math.floor(parent.scrollLeft/m.dx)
 const from=Math.max(0,lead-(vertical?2:6))*m.cols
 const to=Math.min(rows.length,(lead+(vertical?Math.ceil(parent.clientHeight/m.dy)+4:Math.ceil(parent.clientWidth/m.dx)+10))*m.cols)
 const signature=[from,to,m.w,m.h].join('/')
 if(!force&&parent._view===signature)return
 parent._view=signature
 const space=parent._space,parts=parent._parts
 space.style.height=vertical?Math.ceil(rows.length/m.cols)*m.dy+20+'px':'1px'
 space.style.width=vertical?'1px':rows.length*m.dx+22+'px'
 for(const [i,node] of parts){
  if(i>=from&&i<to&&node._record===rows[i])continue
  const refs=sampleNodes.get(node.dataset.key)
  if(refs?.[key]===node){delete refs[key];if(!refs.grid&&!refs.strip)sampleNodes.delete(node.dataset.key)}
  node.remove();parts.delete(i)
 }
 const frag=document.createDocumentFragment()
 for(let i=from;i<to;i++){
  const f=rows[i]
  let b=parts.get(i)
  if(!b){
   b=tile(f,i,vertical);b._record=f;b._frame=i;parts.set(i,b);frag.append(b)
   if(f._proof)b.firstElementChild.src='/'+f._proof
  }
  trackTile(f,b,vertical);if(force)pairBadge(b,f)
  b.setAttribute('aria-posinset',i+1);b.setAttribute('aria-setsize',rows.length)
  b.classList.toggle('sel',f.id===id);b.querySelector('input').checked=checked.has(f.id)
  sizeLayer(b,{x:m.x+(vertical?i%m.cols:i)*m.dx,y:m.y+(vertical?Math.floor(i/m.cols)*m.dy:0),width:m.w,height:m.h})
 }
 parent.append(frag)
 requestFilmThumbs()
 if(!force)scheduleStripLooks(80)
}
function queueFilmWindows(){
 if(!windowTick)windowTick=requestAnimationFrame(()=>{
  windowTick=0
  filmViewport($('grid'));filmViewport($('strip'))
 })
}
function scrollAcross(node,left,instant=false){
 cancelAnimationFrame(node._scrollMove)
 const from=node.scrollLeft,to=cap(left,0,Math.max(0,node.scrollWidth-node.clientWidth))
 if(instant||reduced()||Math.abs(from-to)<1){node.scrollLeft=to;return}
 if(!node._manualScroll){
  node._manualScroll=()=>cancelAnimationFrame(node._scrollMove)
  for(const key of ['pointerdown','wheel'])node.addEventListener(key,node._manualScroll,{passive:true})
 }
 const start=performance.now(),duration=325*motionFactor()
 const move=t=>{
  if(!node.isConnected)return
  const p=cap((t-start)/duration)
  node.scrollLeft=from+(to-from)*rollBezier(p)
  if(p<1)node._scrollMove=requestAnimationFrame(move)
 }
 node._scrollMove=requestAnimationFrame(move)
}
function showFilmFrame(area,key=id,instant=false){
 const host=$(area)
 if(!host.clientWidth||!host.clientHeight)return
 if(host._windowed){
  const n=host._indices.get(key)
  if(n==null){filmViewport(host);return}
  const m=filmMetrics(host)
  if(area==='grid'){
   const y=m.y+Math.floor(n/m.cols)*m.dy
   if(y<host.scrollTop||y+m.h>host.scrollTop+host.clientHeight)host.scrollTop=y-(host.clientHeight-m.h)/2
  }else{
   const x=m.x+n*m.dx
   if(x<host.scrollLeft||x+m.w>host.scrollLeft+host.clientWidth)scrollAcross(host,x-(host.clientWidth-m.w)/2,instant||Math.abs(x-host.scrollLeft)>host.clientWidth*3)
  }
  filmViewport(host)
 }else{
  const chosen=host.querySelector('.tile[data-key="'+CSS.escape(key)+'"]')||host.querySelector('.sel')
  if(!chosen)return
  if(area==='strip')scrollAcross(host,host.scrollLeft+centerX(getBox(chosen))-centerX(getBox(host)),instant)
  else chosen.scrollIntoView({block:'nearest',inline:'center',behavior:'instant'})
 }
}
function windowFilm(parent,rows){
 const big=rows.length>144
 if(!!parent._windowed!==big){
  parent.classList.toggle('windowFilm',big)
  parent.replaceChildren()
  parent._windowed=big;parent._parts=new Map()
  if(big){
   const space=parent._space=el('div','');space.className='filmExtent';space.setAttribute('aria-hidden','true')
   parent.append(space)
  }else{parent._rows=null;parent._indices=null;parent._space=null}
 }
 if(!big)return false
 if(parent._rows?.[0]!==rows[0]){parent.scrollTop=0;parent.scrollLeft=0}
 parent._rows=rows;parent._indices=new Map(rows.map((f,i)=>[f.id,i]));parent._view=''
 const m=filmMetrics(parent)
 parent._space.style.height=parent.id==='grid'?Math.ceil(rows.length/m.cols)*m.dy+20+'px':'1px'
 parent._space.style.width=parent.id==='grid'?'1px':rows.length*m.dx+22+'px'
 filmViewport(parent,true)
 return true
}
function initFilmWindows(){
 const observer=new ResizeObserver(queueFilmWindows)
 for(const parent of [$('grid'),$('strip')]){
  observer.observe(parent)
  parent.addEventListener('scroll',queueFilmWindows,{passive:true})
 }
 $('tileSize').addEventListener('input',queueFilmWindows)
}


let visibleThumbTimer=0
function requestFilmThumbs(){
 clearTimeout(visibleThumbTimer)
 visibleThumbTimer=setTimeout(()=>{
  const ids=new Set()
  const add=f=>{if(f&&!f.thumb&&(!f._sent||performance.now()-f._sent>8000)){ids.add(f.id);f._sent=performance.now()}}
  add(active());for(const key of deckKeys)add(recordsById.get(key))
  const rows=room==='roll'?gridRows:sequence
  const i=rows.indexOf(active());add(adjacent(rows,i,-1));add(adjacent(rows,i,1))
  const host=room==='roll'?$('grid'):$('strip')
  for(const node of host.querySelectorAll('.tile'))add(node._record)
  if(ids.size)send({op:'thumbWindow',ids:[...ids]})
 },38)
}
