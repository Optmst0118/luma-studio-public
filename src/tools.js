const bands=[['black','黑色'],['shadow','阴影'],['mid','中间调'],['high','高光'],['white','白色']]
let values=[],zone=-1,hDrag=null,channel='rgb',curveDrag=null,shapeDrag=null,question=null,renderedId=''
const palette={rgb:'#eeeef0',r:'#ff7873',g:'#76dfa5',b:'#6cafff'}
const cap=(x,l=0,h=1)=>Math.min(h,Math.max(l,x))
const changed=f=>!!f&&JSON.stringify(f.d)!==JSON.stringify(f.applied)
function confirmEdit(label,body,ok,fn,alternative,altFn){
 question=fn;txt('qTitle',label);txt('qBody',body||'');$('qBody').hidden=!body;txt('qOK',ok);$('qAlt').hidden=!alternative
 $('qAlt').onclick=()=>{$('confirm').close();altFn?.()};txt('qAlt',alternative||'')
 showAction($('confirm'))
}
let stageFrame=0
function stageThrottled(){
 if(!stageFrame)stageFrame=requestAnimationFrame(()=>{stageFrame=0;if(id&&room==='edit'){
  // No serialization of brush paths or full DOM scan per display tick.
  const f=active();f.d=d;rememberDraft(f)
  if(!protectedPhoto())$('apply').disabled=$('revert').disabled=false
  txt('pending','预览中');$('pending').classList.add('gold')
 }})
}
function stageChange(){
 cancelAnimationFrame(stageFrame);stageFrame=0
 if(!id)return
 if(active().d?.palette!==d.palette)scheduleStripLooks(180)
 if(d.grain||d.vignette||d.fade||d.emulsion||d.glow||d.paperWarm||d.paperEV||d.paperContrast||d.palette?.grain||['film','glow'].includes(d.palette?.texture))d=importFinish(d)
 active().d=d;rememberDraft(active());if(guide)guideBar();else syncFlowDock()
 const dirty=changed(active())
 $('apply').disabled=$('revert').disabled=!dirty
 txt('pending',dirty?'预览中':'已应用')
 $('pending').classList.toggle('gold',dirty)
 if(protectedPhoto())$('revert').disabled=true
 document.querySelectorAll('[data-key="'+id+'"]').forEach(b=>b.classList.toggle('dirty',dirty))
}
function applySet(arr=[active()],done){
 let data={};for(let f of arr)if(changed(f))data[f.id]=copy(f.d)
 if(!Object.keys(data).length){done?.();return}
 if(pendingSave)return toast('正在保存')
 pendingSave={data,done}
 send({op:'saveSet',edits:data})
}
let pendingSave=null
function savedSet(){
 if(!pendingSave)return
 let {data,done}=pendingSave;pendingSave=null
 for(let f of files)if(data[f.id]){f.applied=data[f.id];writeDraft(f);document.querySelectorAll('[data-key="'+f.id+'"]').forEach(b=>b.classList.toggle('dirty',changed(f)))}
 stageChange();toast('已应用 · 原片保留');done?.()
}
function revertSet(){refine=pickingColor=false;
 if(!id||!changed(active()))return
 overlay=-1;aiMode=false;split=false;resetView=true;update('取消预览',copy(active().applied),true)
}
function resolveChanges(next){
 if(styleDraft)return leaveStyle(()=>resolveChanges(next))
 const pending=files.filter(changed)
 if(!pending.length)return next()
 confirmEdit('还有 '+pending.length+' 张未应用','要保存这些调整吗？','应用并继续',()=>applySet(pending,next),'放弃调整',()=>{for(const f of pending){clearTimeout(f.draftTimer);f.draftTimer=null;storeLocal('draft.'+f.id,null)}next()})
}
function requestExit(){
 if(styleSaving)return toast('正在保存')
 savePreferences()
 if(importState?.running){
  if(importState.splice){$('cutStatus').hidden=false;return toast('导入进行中，可取消后退出')}
  if(!$('loadRoll').open)showAction($('loadRoll'))
  txt('transferStatus','导入进行中，可取消后退出')
  return
 }
 if(pendingSave)return toast("正在保存，请稍后关闭")
 if($('confirm').open)return
 document.querySelectorAll('dialog.actionSheet[open]:not(#cloudReview)').forEach(x=>x.close())
 const go=()=>resolveChanges(()=>send({op:'quit'}))
 if(busy)confirmEdit('任务仍在运行','退出会中止本次任务。','停止并退出',()=>{send({op:'cancel'});go()})
 else go()
}
function finishDrag(label,prev){
 if(!prev||JSON.stringify(prev)===JSON.stringify(d))return
 cancelAnimationFrame(pendingFast);pendingFast=null;clearTimeout(qualityTimer)
 commit(label,prev);save();render()
}
function chart(c,alpha=1){
 const g=c.getContext('2d'),W=c.width,H=c.height;g.clearRect(0,0,W,H)
 if(!values.length)return
 g.save();g.globalAlpha=alpha;g.globalCompositeOperation='screen'
 let max=Math.max(...values.flatMap(a=>a.slice(1,-1)),1)
 values.forEach((a,i)=>{
  g.fillStyle=['#ec504aad','#46c682a8','#408af6bf'][i];g.beginPath();g.moveTo(0,H)
  a.forEach((v,j)=>g.lineTo(j*W/255,H-H*Math.min(.99,.97*Math.sqrt(v/max))))
  g.lineTo(W,H);g.fill()
 });g.restore()
}
function drawHistogram(){
 const c=$('hist'),g=c.getContext('2d'),W=c.width,H=c.height
 chart(c)
 for(let j=0;j<5;j++){
  if(zone===j){g.fillStyle='#e3efff20';g.fillRect(W*j/5,0,W/5,H)}
  g.fillStyle='#ffffff23';g.fillRect(j*W/5,0,1,H)
 }
 const b=bands[zone]
 txt('histInfo',b?b[1]+'  '+(d[b[0]]||0):gamutWarning?'剪切警告':'RGB · P3')
 if($('curve'))drawCurve()
}
function setupHistogram(){
 const c=$('hist')
 const index=e=>cap(Math.floor((e.clientX-c.getBoundingClientRect().left)/c.clientWidth*5),0,4)
 c.onpointerdown=e=>{
  if(!id||e.button!==0||protectedPhoto())return;zone=index(e)
  hDrag={old:copy(d),x:e.clientX,key:bands[zone][0]};c.setPointerCapture(e.pointerId)
 }
 c.onpointermove=e=>{
  if(!id)return
  if(!hDrag)zone=index(e)
  else{
   const {old,x,key}=hDrag;d[key]=cap(Math.round(10*((old[key]||0)+(e.clientX-x)*.82))/10,-100,100)
   scheduleQuick();stageThrottled()
   txt('stepInfo',bands[zone][1]+' '+(old[key]||0)+' → '+d[key])
   const row=document.querySelector('.slider[data-s="'+key+'"]:not([data-local])')
   if(row){for(let input of row.querySelectorAll('input'))input.value=d[key];row.repaint?.()}
  }
  drawHistogram()
 }
 c.onlostpointercapture=()=>{if(hDrag)finishDrag('直方图 · '+bands[zone][1],hDrag.old);hDrag=null;zone=-1;drawHistogram()}
 c.onpointerleave=()=>{if(!hDrag){zone=-1;drawHistogram()}}
 c.ondblclick=e=>{let [key,title]=bands[index(e)];update('复位'+title,{[key]:0})}
}
function curvePanel(a){
 a.innerHTML='<div class="panel curves"><div class=row><b>点曲线</b><button onclick="resetCurve()">复位通道</button></div><div class="seg colors">'+Object.keys(palette).map(k=>'<button style="color:'+palette[k]+'" class="'+(k===channel?'on':'')+'" onclick="channel=&quot;'+k+'&quot;;showPanel()">'+k.toUpperCase()+'</button>').join('')+'</div><canvas id=curve width=620 height=532 title="拖动添加或移动控制点 · 右键删除"></canvas><div class=row><small>输入 / 输出</small><b id=xy>—</b></div><div class="seg"><button onclick="curveLook(0)">线性</button><button onclick="curveLook(1)">柔和 S</button><button onclick="curveLook(2)">哑光</button></div></div>'
 let c=$('curve')
 const at=e=>{let r=c.getBoundingClientRect();return [cap((e.clientX-r.left)/r.width),cap(1-(e.clientY-r.top)/r.height)]}
 const nearest=([x,y])=>curvePoints().findIndex(p=>Math.hypot(p[0]-x,p[1]-y)<.042)
 c.oncontextmenu=e=>{e.preventDefault();let i=nearest(at(e)),p=copy(curvePoints());if(i>0&&i<p.length-1){p.splice(i,1);setCurve(p)}}
 c.onpointerdown=e=>{
  if(e.button!==0)return
  const p=at(e),old=copy(d);let pts=copy(curvePoints()),i=nearest(p)
  if(i<0){
   if(p[0]<.01||p[0]>.99||pts.some(q=>Math.abs(q[0]-p[0])<.009))return
   pts.push(p);pts.sort((a,b)=>a[0]-b[0]);i=pts.indexOf(p)
  }
  d.curves={...d.curves,[channel]:pts}
  curveDrag={old,i};c.setPointerCapture(e.pointerId);c.onpointermove(e)
 }
 c.onpointermove=e=>{
  let [x,y]=at(e)
  if(curveDrag){
   let pts=curvePoints(),i=curveDrag.i
   x=i===0?0:i===pts.length-1?1:cap(x,pts[i-1][0]+.004,pts[i+1][0]-.004)
   pts[i]=[x,y];drawCurve();scheduleQuick();stageThrottled()
  }
  txt('xy',Math.round(x*255)+' / '+Math.round(y*255))
 }
 c.onlostpointercapture=()=>{if(curveDrag)finishDrag('曲线 · '+channel,curveDrag.old);curveDrag=null}
 drawCurve()
}
function curvePoints(){return d.curves?.[channel]||[[0,0],[1,1]]}
function setCurve(points){update('曲线 · '+channel,{curves:{...d.curves,[channel]:points}})}
function resetCurve(){setCurve([[0,0],[1,1]])}
function curveLook(i){setCurve([[[0,0],[1,1]],[[0,0],[.22,.18],[.5,.5],[.78,.82],[1,1]],[[0,.065],[.25,.25],[.72,.76],[1,.95]]][i])}
function drawCurve(){
 const c=$('curve'),g=c.getContext('2d'),W=c.width,H=c.height
 chart(c,.35)
 g.strokeStyle='#ffffff29';g.lineWidth=1.4;g.beginPath()
 for(let i=1;i<4;i++){g.moveTo(i*W/4,0);g.lineTo(i*W/4,H);g.moveTo(0,i*H/4);g.lineTo(W,i*H/4)}
 g.moveTo(0,H);g.lineTo(W,0);g.stroke()
 const p=curvePoints();g.lineWidth=3;g.strokeStyle=palette[channel];g.beginPath()
 const slopes=p.slice(1).map(([x,y],i)=>(y-p[i][1])/(x-p[i][0]))
 const tangents=p.map((pt,i)=>{let l=slopes[i-1],r=slopes[i];return !i?r:i===p.length-1?l:l*r>0?2*l*r/(l+r):0})
 g.moveTo(p[0][0]*W,(1-p[0][1])*H)
 for(let i=1;i<p.length;i++){
  const [x,y]=p[i-1],[u,v]=p[i],step=(u-x)/3
  g.bezierCurveTo((x+step)*W,(1-y-step*tangents[i-1])*H,(u-step)*W,(1-v+step*tangents[i])*H,u*W,(1-v)*H)
 }
 g.stroke()
 for(const [x,y] of p){g.beginPath();g.arc(x*W,(1-y)*H,8,0,Math.PI*2);g.fillStyle='#202126';g.fill();g.stroke()}
}
function startShape(e){
 if(refine||panel!==6||e.altKey||!e.target.closest('#photo')||e.target.closest('#divider'))return false
 const m=d.masks?.[maskIndex]
 if(!['radial','gradient'].includes(m?.type))return false
 shapeDrag=copy(d);moveShape(e);return true
}
function moveShape(e){
 const m=d.masks[maskIndex],r=img.getBoundingClientRect(),x=cap((e.clientX-r.left)/r.width),y=cap((e.clientY-r.top)/r.height)
 if(m.type==='radial'){m.x=Math.round(x*100);m.y=Math.round(y*100)}
 else {const t=(m.angle||0)*Math.PI/180;m.level=Math.round(100*cap(.5+(y-.5)*Math.cos(t)+(x-.5)*Math.sin(t)))}
 overlay=maskIndex;stageThrottled();scheduleQuick()
}
let selectedHue=0
const hueBands=[['红',0],['橙',32],['黄',60],['绿',120],['青',180],['蓝',225],['紫',275],['洋红',325]]
function mixerPanel(){
 const [name,angle]=hueBands[selectedHue],key='hsl'+selectedHue
 return '<div class=mixer style="--h:'+angle+'"><div class=hues>'+hueBands.map(([label,hue],i)=>'<button class="'+(selectedHue===i?'chosen':'')+'" title="'+label+'色" style="--tone:hsl('+hue+' 76% 63%)" onclick="selectedHue='+i+';opened.add(3);showPanel()"></button>').join('')+'</div><div class=row><small>'+name+'色</small><button onclick="resetHue()">复位此颜色</button></div>'+slider([key+'h','色相'])+slider([key+'s','饱和度'])+slider([key+'l','明度'])+'</div>'
}
function resetHue(){
 const key='hsl'+selectedHue;update('复位颜色',{[key+'h']:0,[key+'s']:0,[key+'l']:0})
}
