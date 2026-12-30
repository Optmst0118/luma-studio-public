// The export workspace owns the stack. Neither selecting an export frame nor
// opening its folder changes the active negative or the editor's undo history.
let folio=null
function releaseFolio(){
 const p=folio;if(!p)return
 folio=null
 if(p.id===id){txt('name',active().name);$('name').title=active().file;txt('dims',p.dims);txt('meta',active().meta||'');showFilmFrame('strip',id,true)}
 $('strip').querySelector('.exposingFrame')?.classList.remove('exposingFrame')
 p.aborter.abort()
 for(const a of p.animations)a.cancel()
 for(const el of p.inert)el.inert=false
 p.live.remove();p.scene?.remove()
 document.body.classList.remove('exposing','presented')
 if(p.scene&&room==='output'&&!busy)$('submit').focus({preventScroll:true})
}
function folioMotion(node,frames,ms,delay=0,keep=false){
 const a=node.animate(frames,{duration:reduced()?0:ms*motionFactor(),delay:reduced()?0:delay*motionFactor(),easing:routeCurve,fill:keep?'both':'backwards'})
 if(keep)folio.animations.push(a)
 return a
}
function folioSize(){
 const p=folio
 if(!p||p.scene)return
 const area=getBox(canvas),ratio=p.ratio||1.5
 const b=fitRect(rectAt(centerX(area),centerY(area),area.width*.76,area.height*.86),ratio)
 if(b)sizeLayer(p.live,b)
}
function mountFolio(r){
 const live=document.createElement('div')
 live.id='folioLive';live.setAttribute('aria-hidden','true')
 const rows=batch().slice(),contact=printMode&&contactMode,each=contact?+layoutKey.perPage:1
 const list=rows.filter((_,i)=>!(i%each)),n=Math.min(list.length,18)
 const samples=Array.from({length:n},(_,i)=>Math.round(i*(list.length-1)/Math.max(1,n-1)))
 const p=folio={r,id,dims:$('dims').textContent,list,contact,each,live,index:-1,animations:[],inert:[],samples,proofs:new Map(),aborter:new AbortController()}
 document.body.append(live)
 window.addEventListener('resize',()=>{folioSize();positionDelivery()},{signal:p.aborter.signal})
 showFront(0)
}
function folioCard(p,index,node){
 const f=p.list[index]
 if(!f)return
 const draw=(src,finished=false)=>{
  if(p!==folio||!usable(src)||(!finished&&node._finished))return
  const front=node.parentNode===p.live
  if(front&&(p.index!==index||p.scene))return
  if(finished)node._finished=true
  const paper=printMode&&!finished&&!p.contact?deckSheet(f,aspect(src)):null
  paintDeck(node,f,src,paper,false,front?1800:620)
  if(front){
   p.ratio=aspect(node._source);folioSize()
   if(!p.shown){p.shown=true;document.body.classList.add('exposing');folioMotion(p.live,[{opacity:0},{opacity:1}],220)}
   positionDelivery()
  }
 }
 const proof=p.proofs.get(index)
 if(proof?.complete&&proof.naturalWidth)draw(proof,true)
 else{
  const sheet=p.contact&&index===sheetIndex
  const src=sheet?$('pageCanvas'):f.id===id&&sampleBuffer?.id===id?proofSource():preparedPhoto(f)
  if(usable(src))draw(src,sheet)
  else{
   const placeholder=new Image()
   placeholder.onload=()=>draw(placeholder)
   placeholder.src='/'+(f._proof||f.id+'-hd.jpg')
  }
  if(proof)proof.addEventListener('load',()=>draw(proof,true),{once:true})
 }
}
function showFront(i){
 const p=folio;if(!p||p.scene||!p.list[i]||p.index===i)return
 p.index=i
 const f=p.list[i]
 txt('name',p.contact?menuLang('接触印样','Contact sheet'):f.name)
 $('name').title=f.file;txt('dims',(i+1)+' / '+p.list.length);txt('meta','')
 showFilmFrame('strip',f.id,false)
 $('strip').querySelector('.exposingFrame')?.classList.remove('exposingFrame')
 sampleNodes.get(f.id)?.strip?.classList.add('exposingFrame')
 const old=p.live.lastElementChild,n=document.createElement('div')
 n.className='folioCard';n.dataset.key=p.list[i].id;p.live.append(n)
 folioCard(p,i,n)
 if(old){
  if(reduced()){old.remove();return}
  folioMotion(n,[{opacity:0,transform:'translateY(7px) scale(.986)'},{opacity:1,transform:'none'}],235)
  const a=folioMotion(old,[{opacity:1},{opacity:0}],205)
  a.onfinish=()=>old.remove()
 }
}
function advanceFolio(v,r){
 const p=folio;if(!p||p.scene||r!==p.r)return
 if(v.index&&p.index!==v.index-1)showFront(v.index-1)
 if(v.saved&&v.face){
  const i=r.idx-1
  if(!p.samples.includes(i))return
  const proof=new Image()
  p.proofs.set(i,proof)
  proof.onload=()=>{
   if(!folio||p!==folio||p.scene||p.index!==i||i!==p.list.length-1)return
   const n=p.live.lastElementChild
   if(n)folioCard(p,i,n)
  }
  proof.src='data:image/jpeg;base64,'+v.face
 }
}
function nextFolioRoll(){
 const here=loadedAlbum(),i=rollList.findIndex(r=>r===here||albumPath(r.path)===albumPath(currentFolder))
 const next=i<0?null:rollList.slice(i+1).find(r=>r.card&&r.count&&!r.temp&&!r.unavailable)
 return next
}
function editFollowingRoll(){
 const next=nextFolioRoll()
 resetDelivery()
 $('receipt').hidden=true
 albumHome()
 if(next)requestAnimationFrame(()=>{
  if(room==='roll'&&overview&&!busy&&!scanning)loadAlbum(next)
 })
}
function presentFolio(){
 const p=folio
 if(!p||room!=='output'||p.scene)return
 const old=getBox(p.live),can=getBox($('takeUp')),rail=getBox($('export'))
 const scene=p.scene=document.createElement('section')
 scene.id='folioScene'
 scene.setAttribute('aria-label',menuLang('冲印完成','Prints ready'))
 scene.style.top=rail.top+'px'
 const title=printMode?menuLang('冲印完成','Prints ready'):menuLang('导出完成','Export complete')
 scene.innerHTML='<div class="orbit"><div class="orbitCore"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="30"/><path d="M18 32l10 10 18-21"/></svg><strong></strong><small></small></div></div><div class="finalCopy"><div class="finishedRoll"></div><small></small><h2></h2><button class="nextRoll"></button><button class="seeRoll"></button></div><button class="backToPrint"></button>'
 const q=s=>scene.querySelector(s)
 q('.finalCopy small').textContent=(loadedAlbum()?.name||currentFolder.split(/[\\/]/).filter(Boolean).at(-1)||'Luma')
 q('h2').textContent=title
 q('.orbitCore strong').textContent=String(p.r.n).padStart(2,'0')
 q('.orbitCore small').textContent=p.contact?menuLang('接触印样','SHEETS'):printMode?menuLang('张相纸','PRINTS'):menuLang('张照片','FRAMES')
 const next=q('.nextRoll'),open=q('.seeRoll'),back=q('.backToPrint')
 next.textContent=menuLang('编辑下一卷','Next roll')+'　→'
 next.title=nextFolioRoll()?.name||menuLang('返回胶卷架选择下一卷','Choose from the shelf')
 next.onclick=editFollowingRoll
 open.textContent=menuLang('打开输出文件夹','Show in folder');open.onclick=revealResult
 back.textContent='‹　'+menuLang('返回导出','Back to export');back.onclick=resetDelivery
 const holder=q('.finishedRoll'),cassette=$('takeUp').cloneNode(true)
 cassette.removeAttribute('id');cassette.classList.add('cartridge');holder.append(cassette)
 const orbit=q('.orbit'),n=p.samples.length
 orbit.classList.toggle('solo',n===1)
 for(const [j,i] of p.samples.entries()){
  const card=document.createElement('div'),theta=n===1?0:Math.PI*2*j/n-Math.PI/2
  card.className='orbitCard';card.dataset.key=p.list[i].id
  const tilt=n===1?-6:Math.sin(theta*2)*9+Math.cos(theta)*6
  card.style.cssText='left:'+(50+(n>1?48:0)*Math.cos(theta))+'%;top:'+(50+(n>1?47:0)*Math.sin(theta))+'%;--tilt:'+tilt+'deg;z-index:'+(10+Math.round(9*Math.sin(theta)))+';'
  orbit.append(card);folioCard(p,i,card)
 }
 $('deliverySeal').hidden=true;$('receipt').hidden=true
 for(const el of [$('export'),$('transport'),$('stage'),$('paperDialog')])if(el&&!el.inert){el.inert=true;p.inert.push(el)}
 document.body.append(scene);document.body.classList.add('presented')
 const to=getBox(holder)
 folioMotion($('export'),[{transform:'none'},{transform:'translateX(104%)'}],560,0,true)
 folioMotion($('strip'),[{transform:'none',opacity:1},{transform:'translateX(-20%) scaleX(.64)',opacity:1,offset:.46},{transform:'translateX(-100%) scaleX(.12)',opacity:0}],520,0,true)
 folioMotion($('transport'),[{opacity:1},{opacity:0}],170,355,true)
 folioMotion(scene,[{backgroundColor:'#11111200'},{backgroundColor:'#111112'}],500,220)
 const start='translate('+(centerX(can)-centerX(to))+'px,'+(centerY(can)-centerY(to))+'px) scale('+can.height/to.height+')'
 folioMotion(holder,[{transform:start,opacity:0},{transform:start,opacity:1,offset:.06},{transform:'translate(-4vw,14vh) rotate(-17deg) scale(1.08)',offset:.61},{transform:'none'}],850,335)
 folioMotion(p.live,[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'translateX(7vw) scale(.34)'}],515,0,true)
 for(const [j,node] of [...orbit.querySelectorAll('.orbitCard')].entries()){
  const r=getBox(node)
  const start='translate('+(centerX(old)-centerX(r))+'px,'+(centerY(old)-centerY(r))+'px) rotate(-16deg) scale('+Math.min(3,old.height/r.height)+')'
  folioMotion(node,[{transform:start,opacity:0},{opacity:1,offset:.32},{transform:'rotate(var(--tilt))',opacity:1}],720,70+j*22)
 }
 for(const [i,node] of [...scene.querySelectorAll('.finalCopy>:not(.finishedRoll),.orbitCore,.backToPrint')].entries()){
  folioMotion(node,[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],470,600+55*i)
 }
 const tilt=(x,y)=>{
  if(reduced())return
  cassette.style.transform='perspective(580px) rotateY('+x*32+'deg) rotateX('+(-y*25)+'deg) rotateZ('+x*5+'deg)'
  orbit.style.transform='perspective(1800px) rotateY('+x*6+'deg) rotateX('+(-y*6)+'deg)'
 }
 scene.onpointermove=e=>tilt(e.clientX/innerWidth*2-1,e.clientY/innerHeight*2-1)
 scene.onpointerleave=()=>tilt(0,0)
 next.focus({preventScroll:true})
}
