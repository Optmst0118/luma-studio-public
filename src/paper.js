let outputOrigin='edit',reelSource=null,priorPaper=-1
const paperOrder=[5,6,7,8,9,10,0,1,11,2,12,3,4]
const sheetOrder=[0,1,11,2,12,3,4]
const stockOrder=()=>contactMode?sheetOrder:paperOrder
const reduced=()=>$('reduceMotion').checked||matchMedia('(prefers-reduced-motion: reduce)').matches
function backRoom(){
 if(room==='roll')return albumHome()
 if(room==='output'&&outputOrigin==='print'){
  if(busy)return toast('正在导出，可在进度卡片中取消')
  goRoom('print');openLab();return
 }
 library(room==='edit'||(room==='output'&&outputOrigin==='roll'))
}
function chooseFit(v){
 $('coverageMode').value=v;layoutPage()
}
function choosePaper(i){
 const order=stockOrder(),old=+$('paper').value
 if(old===i||!order.includes(i)||room!=='print')return
 rememberSheet()
 turnStock(Math.sign(order.indexOf(i)-order.indexOf(old)))
 restoreSheet(i);layoutPage()
}
function proofStep(dir){
 if(room!=='print')return
 if(contactMode)sheetStep(dir)
 else stepInOrder(dir)
}
function updateProofArrows(){
 const i=sequence.indexOf(active()),pages=Math.ceil(sheetRows().length/Math.max(1,+$('perPage').value))
 for(const dir of [-1,1]){
  const button=document.querySelector(dir<0?'.paperPrev':'.paperNext')
  button.disabled=contactMode?sheetIndex+dir<0||sheetIndex+dir>=pages:!adjacent(sequence,i,dir)
  const name=contactMode?(dir<0?menuLang('上一页','Previous page'):menuLang('下一页','Next page')):(dir<0?menuLang('上一张照片','Previous photo'):menuLang('下一张照片','Next photo'))
  button.title=name+(dir<0?'  ←':'  →');button.setAttribute('aria-label',name)
 }
}
function nextPaper(step){
 const order=stockOrder(),at=order.indexOf(+$('paper').value)
 choosePaper(order[Math.min(order.length-1,Math.max(0,at+step))])
}
function syncReel(i){
 const row=$('paperReel'),order=stockOrder(),at=order.indexOf(i),stock=catalog[i],index=at+1
 const rebuild=reelSource!==pageSource
 if(rebuild){
  reelSource=pageSource
  const proof=document.createElement('canvas'),scale=Math.min(1,370/Math.max(pageSource.width,pageSource.height))
  proof.width=Math.max(1,Math.round(pageSource.width*scale));proof.height=Math.max(1,Math.round(pageSource.height*scale))
  proof.getContext('2d',{colorSpace:'srgb'}).drawImage(pageSource,0,0,proof.width,proof.height)
  row.replaceChildren(...order.map(k=>{
   const f=catalog[k],b=document.createElement('button'),c=document.createElement('canvas'),label=document.createElement('span')
   b.type='button';b.title=f.tag+' · '+f.size.join(' × ')+' mm';b.onclick=()=>choosePaper(k)
   label.textContent=f.name;b.append(c,label)
   const [w,h]=f.size,s=152/Math.max(w,h)
   c.width=Math.round(w*s);c.height=Math.round(h*s)
   const g=c.getContext('2d',{colorSpace:'srgb'});g.fillStyle='white';g.fillRect(0,0,c.width,c.height)
   const [iw,ih]=f.window||[w-6,h-6],x=(w-iw)/2,y=f.window?5:3
   g.scale(s,s);g.beginPath();g.rect(x,y,iw,ih);g.clip()
   const t=Math.max(iw/proof.width,ih/proof.height)
   g.drawImage(proof,(w-t*proof.width)/2,y+(ih-t*proof.height)/2,t*proof.width,t*proof.height)
   return b
  }))
 }
 txt('paperName',stock.name+'　'+stock.tag)
 txt('paperCount',String(index).padStart(2,'0')+' / '+order.length)
 txt('paperCaption',stock.window?'画面 '+stock.window.join(' × ')+' mm　·　宽底边':'左右滑动相纸或使用滚轮切换')
 const active=row.children[at]
 if(!active)return
 for(const b of row.children)b.setAttribute('aria-pressed',String(b===active))
 if(rebuild||priorPaper!==i){
  scrollAcross(row,active.offsetLeft+(active.offsetWidth-row.clientWidth)/2,rebuild)
  priorPaper=i
 }
 updateProofArrows()
}
function setupPaperSwipe(){
 const row=$('paperReel'),canvas=$('pageCanvas')
 for(const area of [row]){
  let start,lockedUntil=0,delta=0,last=0,suppress=false
  area.addEventListener('wheel',e=>{
   if(room!=='print'||e.ctrlKey)return
   e.preventDefault()
   let now=performance.now()
   if(now-last>140)delta=0
   last=now
   if(now<lockedUntil)return
   delta+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*(e.deltaMode===1?18:1)
   if(Math.abs(delta)>30){nextPaper(Math.sign(delta));delta=0;lockedUntil=now+195}
  },{passive:false})
  area.addEventListener('pointerdown',e=>{
   if(room!=='print'||e.button!==0||!e.isPrimary||(area!==row&&e.target.closest('button')))return
   suppress=false;start={x:e.clientX,y:e.clientY,id:e.pointerId}
  })
  area.addEventListener('pointermove',e=>{
   if(!start||start.id!==e.pointerId||!e.buttons)return
   const x=e.clientX-start.x
   if(!suppress&&Math.abs(x)>8&&Math.abs(x)>Math.abs(e.clientY-start.y)){
    suppress=true;area.setPointerCapture(e.pointerId)
   }
   if(suppress&&!reduced())row.style.translate=cap(x*.26,-28,28)+'px 0'
  })
  const end=(e)=>{
   if(!start||start.id!==e.pointerId)return
   let dx=start.x-e.clientX;start=null;row.style.translate=''
   if(suppress&&e.type==='pointerup'&&Math.abs(dx)>28)nextPaper(Math.sign(dx))
   setTimeout(()=>{suppress=false},0)
  }
  area.addEventListener('pointerup',end);area.addEventListener('pointercancel',end)
  area.addEventListener('click',e=>{if(suppress){e.stopImmediatePropagation();e.preventDefault()}},true)
 }
}
