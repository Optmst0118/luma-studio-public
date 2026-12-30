// One cassette, from the library to the transport. A loose folder has no stock.
function reelKey(r,preview=false){
 if(!r||r.temp)return 'blank'
 const look=preview&&styleDraft&&styleDraft.folder===albumPath(r.path)?styleDraft.look:r.stockLook
 const k=look?.params?.film
 return k&&stockMeta[k]?String(k):'house'
}
function cartridge(key){
 if(key!=='house'&&key!=='blank')return sleeve(+key)
 const label=key==='house'?'<i class=registration></i><i class=mark></i>':''
 return '<i class="canister '+key+'" aria-hidden=true><i class=capEnd></i><i class=wrapper>'+label+'</i></i>'
}
function dressCassette(node,key,animate=false){
 if(!node||node.dataset.stock===key)return
 const before=node.dataset.stock
 node.dataset.stock=key
 node.classList.add('cartridge')
 node.innerHTML=cartridge(key)
 if(before&&animate&&!reduced()&&node.getClientRects().length){
  animateCut(node.firstElementChild,[{opacity:.6,transform:'perspective(420px) rotateY(-46deg)'},{opacity:1,transform:'perspective(420px) rotateY(5deg)',offset:.74},{transform:'perspective(420px) rotateY(0deg)'}],380)
  windCassette(node,1)
 }
}
function attachCassette(parent,key,kind){
 if(!parent)return
 let node=parent.querySelector('.'+kind)
 if(!node){
  node=document.createElement('span');node.className=kind;node.setAttribute('aria-hidden','true')
  parent.append(node)
 }
 dressCassette(node,key,true)
 return node
}
function syncTransport(){
 const r=loadedAlbum(),key=reelKey(r,true)
 dressCassette($('rollGlyph'),key,true);dressCassette($('takeUp'),key,true)
 const word=stockMeta[+key]?.[0]
 $('transportRoll').title=[r?.name,word,'返回选片'].filter(Boolean).join(' · ')
 $('rollGlyph').title=word||''
}
function windCassette(parent,sign=1,delay=0){
 if(!parent||reduced())return
 const item=parent.querySelector('.canister')
 if(!item)return
 const hood=item.querySelector('.capEnd'),wrap=item.querySelector('.wrapper')
 item._turn?.cancel();item._shine?.cancel();item._spin?.cancel()
 item._turn=animateCut(item,[{rotate:'0deg'},{rotate:sign*-3.2+'deg',offset:.3},{rotate:sign*.75+'deg',offset:.75},{rotate:'0deg'}],530,delay)
 item._shine=animateCut(wrap,[{backgroundPositionX:'0%',filter:'brightness(1)'},{backgroundPositionX:'50%',filter:'brightness(1.15)',offset:.43},{backgroundPositionX:'100%',filter:'brightness(1)'}],560,delay)
 item._spin=animateCut(hood,[{backgroundPositionX:'0%'},{backgroundPositionX:sign*100+'%'}],500,delay)
}
let reelTravel=null,transportTicket=0
function spoolStart(next,interrupted){
 if(reduced()||overview||!id||room===next)return
 const forward=room==='roll',toRoll=next==='roll',ticket=++transportTicket
 const origin=forward?$('rollGlyph'):$('takeUp'),target=toRoll?$('rollGlyph'):$('takeUp')
 const from=interrupted||getBox(reelTravel||origin)
 reelTravel?.remove();reelTravel=null
 if(!forward&&!toRoll){
  windCassette(target,['edit','print','output'].indexOf(room)<['edit','print','output'].indexOf(next)?1:-1)
  return
 }
 if(!from?.width)return
 requestAnimationFrame(()=>{
  if(room!==next||ticket!==transportTicket||overview)return
  flyCassette(from,target,forward)
 })
}
function flyCassette(from,target,forward,shelf=false){
  const to=getBox(target)
  if(!to?.width||!from?.width||reduced())return
  const el=document.createElement('span')
  el.className='shuttle';el.setAttribute('aria-hidden','true')
  dressCassette(el,target.closest('.cartridge')?.dataset.stock||'blank')
  document.body.append(el);reelTravel=el
  const duration=shelf?460:436,delay=shelf?0:forward?287:0
  const pose=(x,y,w,h,angle,twist)=>'translate3d('+x+'px,'+y+'px,0) perspective(550px) rotateY('+angle+'deg) rotateZ('+twist+'deg) scale('+w/50+','+h/100+') translate(-50%,-50%)'
  const wrap=r=>pose(centerX(r),centerY(r),r.width,r.height,0,0)
  const low=forward?to:from,high=forward?from:to
  const mid=shelf?pose(centerX(low)*.47+centerX(high)*.53,Math.min(centerY(low),centerY(high))+5,
    (low.width+high.width)*.59,(low.height+high.height)*.59,26,6):pose(centerX(low)*.61+centerX(high)*.39,centerY(low)*.34+centerY(high)*.66,low.width*1.1,low.height*1.10,-25,-10)
  const frames=[{transform:wrap(high)},{transform:mid,offset:.46},{transform:wrap(low)}]
  if(!forward){frames.reverse();frames[1].offset=.54}
  filmPlay(el,frames,{duration,delay,easing:'cubic-bezier(.36,.04,.16,1)'},true)
  filmPlay(target,[{opacity:0},{opacity:0,offset:.88},{opacity:1}],{duration,delay})
  windCassette(el,forward?1:-1,delay)
  const flight=el.getAnimations()[0]
  flight?.finished.then(()=>{if(reelTravel===el)reelTravel=null},()=>{el.remove();if(reelTravel===el)reelTravel=null})
}
function importReel(){
 const target=rollList.find(r=>r.name===$('targetRoll').value),parent=$('transferThumbs')
 if(parent.hidden)return
 const badge=attachCassette(parent,reelKey(target),'importShell')
 if(parent._choice!==(target?.path||'new')){
  parent._choice=target?.path||'new'
  windCassette(badge)
  parent.querySelectorAll('img').forEach((im,i)=>animateCut(im,[{translate:'-13px 0',opacity:.38},{translate:'0 0',opacity:1}],310,i*28))
 }
}
function feedReel(){
 windCassette($('transferThumbs'))
 const thumbs=[...$('transferThumbs').querySelectorAll('img')]
 thumbs.forEach((im,i)=>animateCut(im,[{translate:'0 0'},{translate:'-13px 0',filter:'brightness(1.12)',offset:.34},{translate:'0 0',filter:'brightness(1)'}],490,(thumbs.length-i)*26))
}
let windingPath=''
function rollArrived(){
 if(!windingPath)return
 const r=rollList.find(row=>albumPath(row.path)===windingPath)
 if(!r)return
 windingPath=''
 requestAnimationFrame(()=>{
  for(const node of [r.card,r.railButton]){
   if(!node?.isConnected||!node.clientWidth)continue
   windCassette(node,1,55)
   animateCut(node.querySelector('.coverPrint,.railThumb'),[{scale:'.965 1',opacity:.77},{scale:'1.01 1',opacity:1,offset:.72},{scale:'1'}],500)
  }
  if(r===loadedAlbum())windCassette($('rollGlyph'))
 })
}
function initTransport(){
 dressCassette($('emptyCore'),'blank')
 syncTransport()
 const band=$('strip')
 let raf=0,prev=-1
 band.addEventListener('scroll',()=>{
  if(raf||reduced())return
  raf=requestAnimationFrame(()=>{
   raf=0
   const x=band.scrollLeft
   if(x===prev)return
   prev=x
   $('takeUp').style.setProperty('--spin',(x*.32%32)+'px')
  })
 },{passive:true})
}
