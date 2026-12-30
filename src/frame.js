// Coordinates are fractions of the movable part of each photograph, per frame and stock.
const positions=new Map(),rollPositions=new Map(),paperUndo=[]
let finalPaperTimer,viewport,inkSignature='',inkSerial=0,inkTimer,inkImage,frameRequest,positionPending
function positionKey(key=id){return key+'-'+$('paper').value}
function rollKey(key=id){
 const folder=frameFolder(recordsById.get(key))
 return (folder||key)+'|'+$('paper').value
}
function positionFor(key=id){
 const k=positionKey(key)
 if(!positions.has(k))positions.set(k,stored('frame.'+k))
 const single=positions.get(k)
 if(single)return single
 const common=rollKey(key)
 if(!rollPositions.has(common))rollPositions.set(common,stored('rollFrame.'+common,{zoom:1,x:50,y:50}))
 const initial={...rollPositions.get(common)}
 positions.set(k,initial);return initial
}
function keepPosition(v,k=positionKey(),common=rollKey()){
 if(positionPending?.k===k)positionPending=null
 positions.set(k,v)
 storeLocal('frame.'+k,v)
}
function forgetPosition(){keepPosition({x:50,y:50,zoom:1})}
function rememberPosition(){
 paperUndo.push([positionKey(),{...positionFor()}])
 if(paperUndo.length>120)paperUndo.shift()
}
function undoPosition(){
 const n=paperUndo.findLastIndex(([k])=>k===positionKey())
 if(n<0)return
 const [,v]=paperUndo.splice(n,1)[0];keepPosition(v);layoutPage()
}
function setPosition(v){
 const k=positionKey(),common=rollKey()
 if(positionPending&&positionPending.k!==k)flushPosition()
 positionPending={k,common,v};positions.set(k,v)
 clearTimeout(finalPaperTimer)
 if(!frameRequest)frameRequest=requestAnimationFrame(()=>{
  frameRequest=0
  if(room==='print'&&positionPending)layoutPage(true)
 })
 finalPaperTimer=setTimeout(()=>{flushPosition();if(room==='print'&&positionKey()===k)layoutPage()},125)
}
function flushPosition(){
 if(positionPending){const {v,k,common}=positionPending;keepPosition(v,k,common)}
}
function resetPosition(){rememberPosition();setPosition({zoom:1,x:50,y:50})}
function zoomPaper(z,point,old=positionFor()){
 if(!viewport||contactMode)return
 const {iw,ih,cw,ch,zoom}=viewport
 z=cap(z,1,6)
 const at=(size,span,bias,focus)=>{
  const next=span*z/zoom
  if(next<=size)return 50
  const p=(focus*size+(span-size)*(span<size?.5:bias/100))/span
  return cap(100*(p*next-focus*size)/(next-size),0,100)
 }
 setPosition({zoom:z,x:at(iw,cw,old.x,point?.x??.5),y:at(ih,ch,old.y,point?.y??.5)})
}
function bindFrame(){
 const c=$('pageCanvas'),pointers=new Map()
 let base,lastWheel=0
 function coords(e){
  const r=c.getBoundingClientRect(),v=viewport
  return {x:((e.clientX-r.left)/r.width*v.W-v.left)/v.iw,y:((e.clientY-r.top)/r.height*v.H-v.top)/v.ih}
 }
 const valid=()=>room==='print'&&!barePrint&&!washActive&&!contactMode&&viewport&&id===printSource
 const distance=()=>{let [a,b]=[...pointers.values()];return Math.hypot((a.x-b.x)*viewport.iw,(a.y-b.y)*viewport.ih)}
 function start(){
  const [a,b]=[...pointers.values()]
  base={p:b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:a,v:{...positionFor()},dist:b?distance():0}
 }
 c.addEventListener('pointerdown',e=>{
  if(!valid()||e.button!==0)return
  let a=coords(e)
  if(a.y>1&&!$('lettering').hidden){$('inscription').focus();return}
  if(a.x<0||a.y<0||a.x>1||a.y>1||pointers.size>=2)return
  e.preventDefault();c.setPointerCapture(e.pointerId)
  if(!pointers.size)rememberPosition()
  pointers.set(e.pointerId,a);start()
 })
 c.addEventListener('pointermove',e=>{
  if(!valid()||!pointers.has(e.pointerId))return
  const a=coords(e);pointers.set(e.pointerId,a)
  if(pointers.size===2){zoomPaper(base.v.zoom*distance()/Math.max(.01,base.dist),base.p);return}
  const {iw,ih,cw,ch}=viewport
  const shift=(init,delta,box,span)=>span>box+.001?cap(init-delta*box*100/(span-box),0,100):50
  setPosition({zoom:base.v.zoom,x:shift(base.v.x,a.x-base.p.x,iw,cw),y:shift(base.v.y,a.y-base.p.y,ih,ch)})
 })
 function release(e){
  if(!pointers.delete(e.pointerId))return
  if(pointers.size)start()
  else if(base&&JSON.stringify(base.v)===JSON.stringify(positionFor()))paperUndo.pop()
 }
 c.onpointerup=c.onpointercancel=c.onlostpointercapture=release
 c.onwheel=e=>{
  if(!valid())return
  e.preventDefault()
  const t=performance.now()
  if(!lastWheel||t-lastWheel>360)rememberPosition()
  lastWheel=t
  zoomPaper(positionFor().zoom*Math.exp(-cap(e.deltaY*(e.deltaMode===1?16:1),-180,180)*.0019),coords(e))
 }
 c.ondblclick=()=>{if(valid())resetPosition()}
 $('paperZoom').onpointerdown=rememberPosition
 $('paperZoom').onkeydown=()=>rememberPosition()
 $('paperZoom').oninput=e=>{e.stopPropagation();zoomPaper(+e.target.value/100)}
}
function noteConfig(){
 return {text:$('inscription').value.trim(),place:$('place').value.trim(),autoDate:$('stampDate').checked,font:$('hand').value,ink:$('inkTone').value}
}
const letteringCache=new Map()
function drawInk(ctx,paper,W,H,top,ih){
 const caption=noteConfig()
 const sig=JSON.stringify([caption.autoDate?id:'',paper,caption])
 if(sig!==inkSignature){
  inkSignature=sig;const existing=letteringCache.get(sig)
  inkImage=existing?.image||null;clearTimeout(inkTimer);inkSerial++
  txt('dateLabel',caption.autoDate?(existing?.date||'读取中…'):'拍摄日期')
  const key=inkSerial
  if(!existing&&(caption.autoDate||caption.text||caption.place)){
   const current=id
   inkTimer=setTimeout(()=>{if(current===id&&key===inkSerial)send({op:'inkPreview',id:current,key,layout:{paper,caption}})},noteEdited?65:0)
  }
 }
 if(inkImage)ctx.drawImage(inkImage,0,top+ih,W,H-top-ih)
}
function receiveInk(v){
 if(v.inkKey!==inkSerial)return
 const preview=new Image()
 preview.onload=()=>{
  if(inkSerial!==v.inkKey)return
  inkImage=preview
  letteringCache.set(inkSignature,{image:preview,date:v.dateText||'无拍摄日期'})
  if(letteringCache.size>18)letteringCache.delete(letteringCache.keys().next().value)
  if($('stampDate').checked)txt('dateLabel',v.dateText||'无拍摄日期')
  if(room==='print'||printMode)layoutPage()
 }
 preview.src='data:image/png;base64,'+v.inkPreview
}
function frameControls(win){
 $('lettering').hidden=!win||contactMode
 $('frameTools').hidden=contactMode
 $('frameUndo').disabled=!paperUndo.some(([k])=>k===positionKey())
 $('paperZoom').value=Math.round(positionFor().zoom*1000)/10
 txt('zoomValue',$('paperZoom').value+'%')
 $('pageCanvas').classList.toggle('movable',!contactMode&&!barePrint)
 $('pageCanvas').title=barePrint?'无边框 · 整幅照片':contactMode?'接触印样':'拖动构图 · 滚轮缩放 · 双击复位'
 $('printGroup').hidden=contactMode||checked.size<2
 txt('groupLabel','套用到已选 '+checked.size+' 张')
 txt('pageContinue',printBatch()?'导出已选 '+checked.size+' 张　→':'继续导出　→')
}
function printBatch(){
 if(!checked.size||checked.size===1||contactMode)return false
 return $('allPaper').checked
}
function frameFor(f){
 const v=positionFor(f.id)
 return {...layoutKey,...v,mount:!!$('mountPaper').checked,autoOrientation:$('direction').value==='auto',caption:catalog[layoutKey.paper].window?noteConfig():{}}
}
let startBatch=false
function launchBatch(){
 if(!checked.has(id)){
  const first=files.find(f=>checked.has(f.id))
  if(first)openFile(first)
 }
 startBatch=true;$('allPaper').checked=true;openLab()
}
function clearNote(){
 noteEdited=true
 $('stampDate').checked=false;$('place').value=$('inscription').value=''
 $('hand').value='type';$('inkTone').value='black';layoutPage()
}
function cropPanel(){
 const options=[[0,'原片'],[1,'1:1'],[4/3,'4:3'],[3/4,'3:4'],[4/5,'4:5'],[5/4,'5:4'],[3/2,'3:2'],[2/3,'2:3'],[16/9,'16:9'],[9/16,'9:16'],[2.4,'2.4:1'],[2,'2:1']]
 return '<div class="panel cropPanel"><div class=row><b>方向</b>'+
 [['rotate-ccw','向左旋转','rotate(-1)'],['rotate-cw','向右旋转','rotate(1)'],['flip-horizontal','水平翻转','update(&quot;水平翻转&quot;,{flip:!d.flip})']].map(([icon,name,action])=>'<button class=sub title="'+name+'" onclick="'+action+'">'+ic(icon)+'</button>').join('')+
 '</div><div class=rule></div><div class=row><b>裁切比例</b><small id=cropDims>'+outputSize(false).join(' × ')+'</small></div><div class=ratioGrid>'+
 options.map(([v,label])=>'<button aria-pressed="'+((d.ratio||0)===v)+'" onclick="resetView=true;update(&quot;裁切 · '+label+'&quot;,{ratio:'+v+'})"><i style="aspect-ratio:'+(v||1.35)+';'+(v>=1||!v?'width:20px':'height:20px')+'"></i>'+label+'</button>').join('')+'</div>'+
 [['crop','裁切量',0,85],['cx','水平位置'],['cy','垂直位置']].map(slider).join('')+
 '<div class=rule></div><button class="sub wide" onclick="professional()">'+ic('aperture')+'透视与镜头校正 ↗</button></div>'
}
