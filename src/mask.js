let refine=false,pickingColor=false,sampleBuffer=null
let overlay=-1,maskIndex=0,painting=false,erase=false,brushSize=5,renderClock=0,pendingFast
const masknames={face:'人脸',person:'人物',autoSky:'天空',sky:'Apple 天空',gain:'增益高光',color:'颜色范围',gradient:'线性渐变',light:'高光范围',shade:'阴影范围',radial:'径向渐变',brush:'画笔'}
function dynamic(a){
 const f=active(),ms=d.masks||[],peak=f.peak||1,raw=f.linearRaw,src=raw||peak>1&&!d.synthetic
 if(maskIndex>=ms.length)maskIndex=Math.max(0,ms.length-1)
 const m=ms[maskIndex]
 a.innerHTML='<div class=panel><div class=row><b>HDR/RAW</b><button class="'+(d.hdr?'on':'sub')+'" onclick="hdrToggle()">'+(d.hdr?'已启用':'启用 HDR')+'</button></div>'+
 '<div class=hint>'+(raw?'RAW · 16-bit Linear P3':isNegative(f)?(f.linearRaw===false?'RAW · TIFF 兼容解码':'RAW · 正在解码'):src?(f.pq?'HDR P3 · ':f.ultra?'Ultra HDR · ':'Apple 增益图 · ')+peak.toFixed(2)+'× 峰值余量':'单张亮度扩展 · 无法找回纯白细节')+'</div>'+
 (raw?slider(['rawRecovery','高光保留',0,100,1,50]):'')+
 (d.hdr?'<div class=seg><button id=sdrView class="'+(overlay!==-2?'on':'')+'" onclick="showMask(-1)">'+(extended?'实时 HDR':'SDR 映射')+'</button><button id=gainView class="'+(overlay===-2?'on':'')+'" onclick="showMask(-2)">增益分布</button></div>'+
 slider(['strength','增益强度',0,150,1,100])+(!src?slider(['headroom','扩展 EV',.25,4,.05,1.5]):'')+slider(['compress','亮部压缩',0,100,1,raw?0:42])+slider(['fill','暗部补光',0,100,1,raw?0:18])+
 (!raw&&peak>1?'<button class="wide muted" onclick="update(&quot;增益来源&quot;,{synthetic:!d.synthetic})">'+(src?'改用亮度扩展':'使用内嵌增益图')+'</button>':''):'')+
 '<div class=rule></div><div class=row><b>局部蒙版</b></div>'+
 ms.map((x,i)=>'<div class="row maskrow"><button class="'+(maskIndex===i?'on':'')+'" onclick="refine=false;pickingColor=false;maskIndex='+i+';showMask('+i+')">'+ic('layers')+(i+1)+'　'+masknames[x.type]+'</button><div class=push></div><button onclick="modify('+i+',&quot;disabled&quot;)" title="显示或隐藏">'+ic(x.disabled?'eye-off':'eye')+'</button><button title="删除此蒙版" onclick="removeLayer('+i+')">'+ic('trash-2')+'</button></div>').join('')+
 (m?'<div class="seg"><button id=coverage class="'+(overlay===maskIndex?'on':'')+'" onclick="showMask(overlay===maskIndex?-1:maskIndex)">红色覆盖</button><button class="'+(m.invert?'on':'')+'" onclick="modify(maskIndex,&quot;invert&quot;)">反选</button></div>'+
 (m.type==='color'?'<button class="wide sub" onclick="colorPick()"><i id=swatch style="background:color(display-p3 '+(m.sample||[.4,.4,.4]).join(' ')+')"></i>'+ic('pipette')+(pickingColor?'点击画面取色':'重新取色')+'</button>':'')+
 (m.type!=='brush'?'<button class="wide '+(refine?'on':'sub')+'" onclick="refine=!refine;pickingColor=false;erase=false;showPanel()">'+(refine?'完成边缘修饰':'画笔增减选区')+'</button>':'')+
 (m.type==='brush'||refine?'<div class=row><button class="'+(!erase?'on':'')+'" onclick="erase=false;showPanel()">涂抹</button><button class="'+(erase?'on':'')+'" onclick="erase=true;showPanel()">擦除</button><input style="width:100px" type=range min=1 max=20 value="'+brushSize+'" oninput="brushSize=+this.value" title="笔刷大小"></div>':'')+
 (m.type==='gradient'?sliderMask(['angle','角度',-180,180,1,0]):'')+
 (m.type==='radial'?sliderMask(['x','水平中心',0,100,1,50])+sliderMask(['y','垂直中心',0,100,1,50]):'')+
 (!['brush','sky'].includes(m.type)?sliderMask(['level',m.type==='radial'?'半径':'范围',0,100,1,50]):'')+
 (m.type!=='sky'?sliderMask(['soft','羽化',1,100,1,45]):'')+
 sliderMask(['opacity','蒙版强度',0,100,1,100])+sliderMask(['ev','局部曝光',-2,2,.05,0])+(d.hdr?sliderMask(['boost','HDR 增益',-2,2,.05,0]):'')+sliderMask(['warm','色温'])+sliderMask(['sat','饱和度']):'')+'</div>'
 let container=a.firstElementChild
 if(panel===5){
  const rule=container.querySelector('.rule')
  while(rule.nextSibling)rule.nextSibling.remove()
  const pair=editorPair()
  if(pair){
   const choices=el('div',['raw','jpg'].map(k=>'<button class="'+(f===pair[k]?'on':'')+'" aria-pressed="'+(f===pair[k])+'" data-variant="'+k+'">'+k.toUpperCase()+'</button>').join(''))
   choices.className='seg rawSources';choices.onclick=e=>{if(e.target.dataset.variant)pickVariant(e.target.dataset.variant)}
   container.querySelector('.hint').before(choices)
  }
  if(d.hdr&&device)container.insertAdjacentHTML('beforeend','<div class=scope><div class=row><b>高光检查</b><button id=evLabel class=sub onclick="showExposure(0)">复位</button></div><input id=exposureScope type=range min=-4 max=0 step=.1 value="'+inspectExposure+'" oninput="showExposure(+this.value)" title="临时降低预览曝光，检查增益图叠加后的高光"><div class=row><small id=lightPeak></small><small>仅预览</small></div></div>')
  updateScope()
  container.insertAdjacentHTML('beforeend','<button class="sub wide"  onclick="tab(6)">局部蒙版　'+ms.length+'　›</button>')
 }else{
  const rule=container.querySelector('.rule');while(rule.previousSibling)rule.previousSibling.remove();rule.remove()
  const header=container.firstElementChild
  header.querySelector('b').textContent='添加蒙版'
  header.insertAdjacentHTML('afterend',maskShelf())
  if(m){
   const tabs=container.querySelector('.seg')
   tabs.insertAdjacentHTML('afterend',retouchUI(m))
   if(m.type==='brush'||refine){
    const size=container.querySelector('input[title="笔刷大小"]')
    if(size)size.parentNode.insertAdjacentHTML('afterend',tipControls())
   }
  }
  if(m)container.insertAdjacentHTML('beforeend', '<button class="wide '+(m.protect?'on':'sub')+'" onclick="modify(maskIndex,&quot;protect&quot;)">保护亮部</button>'+[['high','高光'],['mid','中间调'],['shadow','阴影'],['clarity','清晰度'],['sharp','锐化',0],['noise','平滑',0]].map(sliderMask).join(''))
 }
 canvas.classList.toggle('brush',panel===6&&(refine||pickingColor||['brush','gradient','radial'].includes(m?.type)))
}
function hdrToggle(){inspectExposure=0;overlay=-1;update('HDR',{...((active().linearRaw||active().ultra||active().pq)?{compress:d.compress??0,fill:d.fill??0}:{}),hdr:!d.hdr});$('fmt').value=d.hdr?'hdr':'tif'}
function sliderMask(args){let m=d.masks[maskIndex];return slider(args,m).replace('data-s=','data-local="1" data-s=')}
function modify(i,key){let layers=copy(d.masks);layers[i][key]=!layers[i][key];update('蒙版开关',{masks:layers})}
function addLayer(t,ready=false){
 if(!t||!masknames[t]||refuseEdit())return
 if(!ready&&machineKinds.includes(t))return requestMatte(t)
 if(ready&&(!machineKinds.includes(t)||panel!==6))return
 refine=false;pickingColor=t==='color';erase=false;let ms=copy(d.masks||[]);maskIndex=overlay=ms.length;ms.push(defaultMask(t));update('添加'+masknames[t],{masks:ms,...(t==='gain'?{hdr:true}:{})});aReveal('#coverage')}
function removeLayer(i){confirmEdit('删除「'+masknames[d.masks[i].type]+'」蒙版？','','删除',()=>deleteMask(i))}
function deleteMask(i){refine=pickingColor=false;let ms=copy(d.masks);ms.splice(i,1);overlay=-1;update('删除蒙版',{masks:ms})}
function showMask(i){inspectExposure=0;overlay=i;showPanel();render()}
function strokePoint(e){
 let r=img.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
 if(x<0||x>1||y<0||y>1)return
 let m=d.masks[maskIndex],pts=(m.type==='brush'?m.strokes:m.touches).at(-1).pts
 if(pts.length&&Math.hypot(x-pts.at(-1)[0],y-pts.at(-1)[1])<.002)return
 pts.push([+x.toFixed(5),+y.toFixed(5)])
 inkLine(pts,r,brushSize,erase?'rgba(82,207,255,.47)':'rgba(255,54,78,.42)',brushTips[brushTip][1]/100)
}
function penDown(e){
 if(panel!==6||!d.masks?.[maskIndex]||e.altKey||!e.target.closest('#photo'))return false
 if(pickingColor){pickPixel(e);return true}
 if(!refine&&d.masks[maskIndex].type!=='brush')return false
 commit('蒙版画笔');painting=true;overlay=maskIndex
 prepareInk(getBox(img))
 let m=d.masks[maskIndex];let strokes=m.type==='brush'?m.strokes:(m.touches??=[]);strokes.push({pts:[],geo:['rotation','flip','ratio','crop','cx','cy'].map(k=>d[k]||0),r:brushSize,v:erase?0:1,soft:brushTips[brushTip][1],flow:brushTips[brushTip][2]});strokePoint(e);return true
}
function penUp(){if(!painting)return;painting=false;showPanel();save();render()}
function tracking(){if(busy&&job==='patch'){$('stop').hidden=false;txt('message',(stage||'启动本地模型')+'　'+Math.floor((performance.now()-renderClock)/1000)+' s')}}
function statusText(){
 if(!id)return
 let s=active(),label=s.linearRaw?(d.hdr?'RAW · HDR':'RAW'):s.peak>1?'HDR '+s.peak.toFixed(2)+'×':d.hdr?'扩展 HDR':''
 txt('dims',[s.w?s.w+' × '+s.h:'正在解码',label].filter(Boolean).join('  ·  '))
}
function scheduleQuick(delay=175){
 clearTimeout(qualityTimer)
 if(!pendingFast)pendingFast=requestAnimationFrame(()=>{pendingFast=null;render(true)})
 qualityTimer=setTimeout(()=>render(),delay)
}

let tileSeq=0,tileTimer,tileKey='',tileBounds=null,lastFast=false
let tileIdentity=''
function onDetail(){
 return !!(tileBounds&&!$('pixel').hidden&&tileIdentity===id+'/'+geometryKey(d)&&room==='edit'&&!resetView&&!aiMode&&overlay===-1)
}
function clearDetail(){
 $('zoom').title='按原片像素查看 · 100%'
 clearTimeout(tileTimer);tileKey='';tileBounds=null;tileSeq++;$('pixel').hidden=true
}
function detailView(k){
 const [W,H]=outputSize(false),zoom=actualZoom()
 if((ticket!==seq||lastFast)&&onDetail()&&z*devicePixelRatio>1.035)return
 if(aiMode||!id||ticket!==seq||lastFast||resetView||z*devicePixelRatio<=1.035||W<=w+1||room==='roll'||room==='print'||printMode){clearDetail();return}
 if(tileBounds){
  let [x,y,tw,th]=tileBounds,cut=Math.max(0,Math.min(1,(k-x)/tw))
  $('tileA').style.clipPath='inset(0 0 0 '+(split?cut*100:0)+'%)'
  $('tileA').style.visibility=peek?'hidden':''
 }
 const n=Math.min(3072,Math.ceil(Math.max(canvas.clientWidth,canvas.clientHeight)/zoom)+96)
 const x=Math.round((W-n)/2-dx/zoom),y=Math.round((H-n)/2-dy/zoom)
 let key=[x,y,n,ticket].join()
 if(key===tileKey)return
 tileKey=key;clearTimeout(tileTimer)
 let s=++tileSeq
 tileTimer=setTimeout(()=>{if(s===tileSeq&&seq===ticket)send({op:'preview',detail:s,ticket,overlay,...previewState(),x,y,n})},115)
}
async function applyTile(v){
 if(v.id!==id||v.detail!==tileSeq||v.ticket!==ticket)return
 try{
  let [a,b]=await Promise.all([readFrame(v.before+'?p='+v.detail,v.w,v.h),readFrame(v.after+'?p='+v.detail,v.w,v.h)])
  if(v.id!==id||v.detail!==tileSeq||v.ticket!==ticket)return
  paintFrame('tileB',a,v.w,v.h,!!d.hdr);paintFrame('tileA',b,v.w,v.h,!!d.hdr&&overlay===-1)
  let [x,y,tw,th]=tileBounds=v.bounds
  Object.assign($('pixel').style,{left:x*100+'%',top:y*100+'%',width:tw*100+'%',height:th*100+'%'})
  tileIdentity=id+'/'+geometryKey(d)
  $('pixel').hidden=false;draw();$('zoom').title='原片细节已加载 · 点击查看 100%'
 }catch{toast('局部预览加载失败')}
}
function colorPick(){
 pickingColor=true;refine=false;overlay=-1;showPanel();render()
}
function pickPixel(e){
 if(!sampleBuffer){colorPick();return toast('取色准备中，请在照片上再点一次')}
 const {bytes,W,H}=sampleBuffer,r=img.getBoundingClientRect()
 const x=cap(Math.round((e.clientX-r.left)/r.width*W),0,W-1),y=cap(Math.round((e.clientY-r.top)/r.height*H),0,H-1)
 const sample=[0,0,0];let n=0
 for(let v=Math.max(0,y-2);v<=Math.min(H-1,y+2);v++)for(let u=Math.max(0,x-2);u<=Math.min(W-1,x+2);u++){
  for(let j=0;j<3;j++)sample[j]+=bytes[4*(v*W+u)+j]/65535
  n++
 }
 const masks=copy(d.masks);masks[maskIndex].sample=sample.map(s=>+(s/n).toFixed(6))
 pickingColor=false;overlay=maskIndex;update('蒙版取色',{masks})
}
