let probe='',probeDrag=null,matteRequest=null,matteClock=0,brushTip=0
const brushTips=[['软笔',86,.48],['硬笔',8,1],['喷笔',100,.21]]
let maskWarmTimer,warmingPhoto=''
function queueMasks(){
 clearTimeout(maskWarmTimer)
 if(!id||room!=='edit'||isBack||warmingPhoto===id)return
 const key=id
 function idle(){
  if(key!==id||room!=='edit')return
  if(pendingFast||painting||drag||lastFast||renderedId!==key){
   maskWarmTimer=setTimeout(idle,350);return
  }
  warmingPhoto=key;send({op:'warmMasks',id:key})
 }
 maskWarmTimer=setTimeout(idle,panel===6?110:1350)
}
const machineKinds=['face','person','autoSky']
function requestMatte(kind){
 if(!id||refuseEdit()||matteRequest)return
 matteRequest={id,num:++matteClock,kind,geometry:geometryKey(d)};showPanel()
 send({op:'findSubject',...matteRequest,d:{rotation:d.rotation,flip:d.flip,crop:d.crop,ratio:d.ratio,cx:d.cx,cy:d.cy}})
}
function receiveMatte(v){
 if(v.matteReady!==matteRequest?.num)return
 const before=matteRequest.geometry;matteRequest=null
 if(id!==v.id||room!=='edit'||panel!==6||protectedPhoto())return
 if(before!==geometryKey(d))return requestMatte(v.kind)
 if(v.matteError||!v.found){
  showPanel();toast(v.matteError?'识别失败，请重试':'未识别到'+masknames[v.kind]);return
 }
 addLayer(v.kind,true)
}
function maskShelf(){
 const cells=[['face','scan-face'],['person','person-standing'],['autoSky','cloud'],['brush','paintbrush'],['gradient','blend'],['radial','circle'],['color','pipette'],['light','sun'],['shade','moon']]
 if(active().sky)cells.push(['sky','cloud-sun'])
 if(active().linearRaw||active().peak>1)cells.push(['gain','sparkles'])
 return '<div class="maskShelf">'+cells.map(([k,icon])=>'<button type=button data-create="'+k+'" '+(matteRequest&&machineKinds.includes(k)?'disabled':'')+' onclick="addLayer(this.dataset.create)">'+ic(icon)+'<span>'+(matteRequest?.kind===k?'识别中…':masknames[k])+'</span></button>').join('')+'</div>'
}
function tipControls(){
 return '<div class="seg tips">'+brushTips.map(([title],i)=>'<button class="'+(i===brushTip?'on':'')+'" onclick="brushTip='+i+';showPanel()"><i></i>'+title+'</button>').join('')+'</div>'
}
function retouchUI(m){
 const enabled=m.skinLow||m.skinHigh
 return '<details class=skin '+(m.type==='face'||enabled?'open':'')+'><summary>高低频磨皮</summary><div class=seg><button onclick="skinMix(36,8)">自然</button><button onclick="skinMix(63,-18)">柔和</button><button onclick="skinMix(0,0)">复位</button></div>'+sliderMask(['skinLow','低频肤色',0,100,1,0])+sliderMask(['skinHigh','高频细节',-60,60,1,0])+'</details>'
}
function skinMix(skinLow,skinHigh){
 const masks=copy(d.masks);Object.assign(masks[maskIndex],{skinLow,skinHigh})
 overlay=-1;update('高低频磨皮',{masks})
}
function probeButton(mode,title,icon='pipette'){
 return '<button class="onImage '+(probe===mode?'on':'')+'" data-probe="'+mode+'" title="'+title+'" aria-pressed="'+(probe===mode)+'" onclick="chooseProbe(this.dataset.probe)">'+ic(icon)+'<span>'+title+'</span></button>'
}
function chooseProbe(value){
 if(!id||refuseEdit())return
 probe=probe===value?'':value;showPanel()
}
function clearProbe(){
 probe='';probeDrag=null;canvas.classList.remove('probing','washing')
}
function installProbes(a){
 canvas.classList.toggle('probing',!!probe);canvas.classList.toggle('washing',probe==='wash')
 if(panel===7){
  a.querySelector('.curves .seg').insertAdjacentHTML('afterend',probeButton('curve','画面取点'))
  return
 }
 if(panel!==0)return
 const fx=d.emulsion||{}
 const area=el('section','<div class="row"><b>胶片质感</b></div><div class="printModes">'+
 [['all','失真','sparkles'],['soft','柔焦','blend']].map(([key,title,icon])=>'<button class="'+(fx[key]?'on':'')+'" aria-pressed="'+!!fx[key]+'" onclick="toggleEmulsion(&quot;'+key+'&quot;)">'+ic(icon)+title+'</button>').join('')+probeButton('wash','涂显影液','paintbrush')+'</div>')
 area.className='emulsionBox'
 restoreButton(area.firstChild,'胶片质感',()=>{clearProbe();resetBlock('胶片质感',['emulsion']);showPanel()})
 a.querySelector('.quickTone').after(area)
 const group=a.querySelectorAll('details')
 group[1]?.querySelector('summary')?.insertAdjacentHTML('afterend',probeButton('white','指定白平衡'))
 group[3]?.querySelector('summary')?.insertAdjacentHTML('afterend',probeButton('hue','画面取色'))
 a.querySelector('.wheels')?.insertAdjacentHTML('afterend',probeButton('grade','采样至当前色轮'))
}
function newEmulsion(){
 return {seed:Math.floor(Math.random()*2147483647),strokes:[],...d.emulsion}
}
function toggleEmulsion(key){
 const fx=newEmulsion();fx[key]=!fx[key]
 clearProbe()
 if(!fx.all&&!fx.soft&&!fx.strokes.length)return resetBlock('胶片质感',['emulsion'])
 update(key==='soft'?'拍立得柔焦':'胶片失真',{emulsion:fx})
}
function sampledRGB(e,raw=false){
 const r=getBox(img),orig=$('orig'),buf=sampleBuffer
 if(!buf||renderedId!==id||r.width<1)return
 const {W,H}=buf,px=raw&&orig._pixels?.length===W*H*4?orig._pixels:buf.bytes
 const x=cap(Math.floor((e.clientX-r.left)*W/r.width),0,W-1),y=cap(Math.floor((e.clientY-r.top)*H/r.height),0,H-1)
 const rgb=[0,0,0];let n=0
 for(let j=Math.max(0,y-3);j<=Math.min(H-1,y+3);j++)for(let i=Math.max(0,x-3);i<=Math.min(W-1,x+3);i++){
  for(let k=0;k<3;k++)rgb[k]+=px[4*(j*W+i)+k]
  n++
 }
 return rgb.map(v=>v/n/65535)
}
function prepareInk(r){
 const ink=$('ink'),q=Math.min(devicePixelRatio,2400/Math.max(r.width,r.height))
 ink.width=Math.max(1,Math.round(r.width*q));ink.height=Math.max(1,Math.round(r.height*q))
 ink.getContext('2d').scale(q,q)
}
function probeStart(e){
 if(!probe||e.altKey||!e.target.closest('#photo'))return false
 const mode=probe
 if(overlay!==-1||aiMode){toast('请先返回完整预览');return true}
 if(mode==='wash'){
  const r=getBox(img),fx=newEmulsion()
  prepareInk(r)
  probeDrag={mode,old:copy(d),pts:[],r}
  fx.strokes=[...fx.strokes,{pts:probeDrag.pts,r:9,soft:96,flow:.86,v:1}]
  d={...d,emulsion:fx};probeMove(e);return true
 }
 const rgb=sampledRGB(e,mode==='white')
 if(!rgb){toast('请等待预览完成');return true}
 const [r,g,b]=rgb,peak=Math.max(...rgb),delta=peak-Math.min(...rgb)
 if(mode==='curve'){
  const x=channel==='rgb'?.229*r+.692*g+.079*b:rgb[['r','g','b'].indexOf(channel)]
  const old=copy(d),points=copy(curvePoints())
  let i=points.findIndex(p=>Math.abs(p[0]-x)<.018)
  if(i<0){
   i=points.findIndex(p=>p[0]>x)
   if(i<1||points.length>=20){toast('请先移除一个点');return true}
   const [a,y]=points[i-1],[u,v]=points[i]
   points.splice(i,0,[x,y+(x-a)*(v-y)/(u-a)])
  }
  d={...d,curves:{...d.curves,[channel]:points}}
  probeDrag={mode,old,i,y:e.clientY,initial:points[i][1]};probeMove(e);return true
 }
 if(mode==='white'){
  if(peak<.03||peak>.995){toast('请取样中性灰');return true}
  // Invert the same log-domain channel gains used in photo.color_table.
  const tint=cap(Math.round(Math.log2((g+.0001)/Math.sqrt((r+.0001)*(b+.0001)))/.002),-100,100)
  const warm=cap(Math.round((Math.log2((b+.0001)/(r+.0001))-.0002*tint)/.0044),-100,100)
  clearProbe();update('指定白平衡',{warm,tint});return true
 }
 if(delta<.012){toast('请选择有颜色的区域');return true}
 const hue=Math.round(((peak===r?(g-b)/delta:peak===g?(b-r)/delta+2:(r-g)/delta+4)*60+360)%360)
 clearProbe()
 if(mode==='grade'){
  update('分级取色',{[activeZone+'Hue']:hue,[activeZone+'Chroma']:Math.round(100*delta/peak)})
 }else{
  const diff=v=>Math.min(Math.abs(v-hue),360-Math.abs(v-hue))
  selectedHue=hueBands.reduce((best,p,i)=>diff(p[1])<diff(hueBands[best][1])?i:best,0)
  opened.add(3);showPanel();aReveal('.mixer')
 }
 return true
}
function aReveal(sel){requestAnimationFrame(()=>$('inspector').querySelector(sel)?.scrollIntoView({block:'nearest'}))}
function probeMove(e){
 const p=probeDrag;if(!p)return
 if(p.mode==='curve'){
  const pt=curvePoints()[p.i]
  pt[1]=cap(p.initial+(p.y-e.clientY)/260)
  drawCurve();txt('xy',pt.map(x=>Math.round(x*255)).join(' / '));scheduleQuick();return
 }
 const {r,pts}=p
 const x=cap((e.clientX-r.x)/r.width),y=cap((e.clientY-r.y)/r.height)
 const last=pts.at(-1)
 if(last&&Math.hypot(last[0]-x,last[1]-y)<.003)return
 pts.push([+x.toFixed(5),+y.toFixed(5)])
 inkLine(pts,r,9,'rgba(250,177,82,.35)',.7)
}
function inkLine(pts,r,radius,color,soft){
 const ctx=$('ink').getContext('2d'),size=Math.min(r.width,r.height)*radius*.01
 const [x,y]=pts.at(-1),[u,v]=pts.at(-2)||[x,y]
 ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=2*size
 ctx.fillStyle=ctx.strokeStyle=color
 ctx.shadowColor=color;ctx.shadowBlur=Math.min(14,size*soft)
 ctx.beginPath()
 if(pts.length===1){ctx.arc(x*r.width,y*r.height,size,0,Math.PI*2);ctx.fill()}
 else{ctx.moveTo(u*r.width,v*r.height);ctx.lineTo(x*r.width,y*r.height);ctx.stroke()}
}
function finishProbe(){
 if(!probeDrag)return
 const p=probeDrag;probeDrag=null
 finishDrag(p.mode==='curve'?'画面曲线':'涂显影液',p.old)
 if(p.mode==='curve'){clearProbe();showPanel()}
}

