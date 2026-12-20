let outputOrigin='edit',reelSource=null,priorPaper=-1
const paperOrder=[5,6,7,8,9,10,0,1,11,2,12,3,4]
const sheetOrder=[0,1,11,2,12,3,4]
const stockOrder=()=>contactMode?sheetOrder:paperOrder
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
function backRoom(){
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
 $('paper').value=i
 if(!contactMode){
  if(catalog[i].window)$('coverageMode').value='fill'
  else if(catalog[old].window)$('coverageMode').value='fit'
 }
 layoutPage()
 const dir=Math.sign(order.indexOf(i)-order.indexOf(old))
 if(!reduced()){
  const c=$('pageCanvas')
  c.getAnimations().forEach(a=>a.cancel())
  c.animate([{opacity:.42,transform:'translateX('+dir*38+'px) rotate('+dir*1.1+'deg) scale(.978)'},{opacity:1,transform:'none'}],{duration:330,easing:'cubic-bezier(.18,.73,.23,1)'})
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
  row.replaceChildren(...order.map(k=>{
   const f=catalog[k],b=document.createElement('button'),c=document.createElement('canvas'),label=document.createElement('span')
   b.type='button';b.title=f.tag+' · '+f.size.join(' × ')+' mm';b.onclick=()=>choosePaper(k)
   label.textContent=f.name;b.append(c,label)
   const [w,h]=f.size,s=152/Math.max(w,h)
   c.width=Math.round(w*s);c.height=Math.round(h*s)
   const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height)
   const [iw,ih]=f.window||[w-6,h-6],x=(w-iw)/2,y=f.window?5:3
   g.scale(s,s);g.beginPath();g.rect(x,y,iw,ih);g.clip()
   const t=Math.max(iw/pageSource.width,ih/pageSource.height)
   g.drawImage(pageSource,(w-t*pageSource.width)/2,y+(ih-t*pageSource.height)/2,t*pageSource.width,t*pageSource.height)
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
  row.scrollTo({left:active.offsetLeft+(active.offsetWidth-row.clientWidth)/2,behavior:rebuild||reduced()?'instant':'smooth'})
  priorPaper=i
 }
 document.querySelector('.paperPrev').disabled=!at
 document.querySelector('.paperNext').disabled=index===order.length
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
   if(suppress&&!reduced())canvas.style.transform='translateX('+Math.max(-75,Math.min(75,x*.36))+'px)'
  })
  const end=(e)=>{
   if(!start||start.id!==e.pointerId)return
   let dx=start.x-e.clientX;start=null;canvas.style.transform=''
   if(suppress&&e.type==='pointerup'&&Math.abs(dx)>28)nextPaper(Math.sign(dx))
   setTimeout(()=>{suppress=false},0)
  }
  area.addEventListener('pointerup',end);area.addEventListener('pointercancel',end)
  area.addEventListener('click',e=>{if(suppress){e.stopImmediatePropagation();e.preventDefault()}},true)
 }
}
