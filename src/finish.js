// The print finish belongs to one photo. Coordinates refer to the visible
// aperture after fit, zoom and pan. The page margin never enters the filter.
const finishFields=[
 ['vignette','暗角',-100,100,0],['grain','银盐颗粒',0,100,0],['glow','高光柔晕',0,100,0],['fade','褪色',0,100,0],
 ['vCenter','暗角中点',0,100,50],['vFeather','暗角羽化',0,100,50],
 ['paperEV','放印 EV',-1.5,1.5,0,.05],['paperContrast','相纸反差',-100,100,0],['paperWarm','相纸暖调',-100,100,0]
]
function withoutFinish(params){
 if(!params?.printFX)return params
 const {printFX,...rest}=params
 return rest
}
function importFinish(params){
 if(!params)return params
 const v={...params},fx={...v.printFX}
 const move=(source,mix=1)=>{
  for(const [key,,min,max,def] of finishFields){
   if(!(key in source))continue
   const value=source[key];delete source[key]
   if(value!=null&&value!==def)fx[key]=cap(def?value:(fx[key]||0)+value*mix,min,max)
  }
  if(source.emulsion){fx.emulsion=source.emulsion;delete source.emulsion}
  const p=source.palette
  if(p&&(p.grain||['glow','film'].includes(p.texture||'film'))){
   const amount=(p.strength??80)*mix/100,depth=(p.depth??64)*amount
   if(p.grain||!p.texture||p.texture==='film')fx.grain=Math.min(100,(fx.grain||0)+Math.round((p.grain?55*amount:0)+(p.texture==='film'||!p.texture?depth*.4:0)))
   if(p.texture==='glow')fx.glow=Math.round(depth)
   source.palette={...p,texture:p.texture==='skin'?'skin':'standard',grain:false}
  }
 }
 if(v.rollLook?.params){
  const roll={...v.rollLook,params:{...v.rollLook.params}}
  move(roll.params,(roll.mix??100)/100);v.rollLook=roll
 }
 move(v)
 if(Object.keys(fx).length)v.printFX=fx
 return v
}
const hasFinish=fx=>!!fx&&(!!(fx.emulsion?.soft||fx.emulsion?.all||fx.emulsion?.strokes?.length)||finishFields.some(([key,,,,def])=>!['vCenter','vFeather'].includes(key)&&(fx[key]??def)!==def))
let barePrint=false,finishGesture=null,washStroke=null,washActive=false,finishSerial=0,finishTimer,finishTarget,finishRect,finishOwner=''
function changeStockMode(mode){
 if(busy)return
 const bare=mode==='bare'
 if(bare!==barePrint)turnStock(bare?1:-1)
 barePrint=bare
 setSheet(mode==='sheet')
}
function setWash(on){
 washActive=!!on
 $('printWash').classList.toggle('on',washActive)
 $('printWash').setAttribute('aria-pressed',String(washActive))
 $('pageCanvas').classList.toggle('washPrint',washActive)
}
function syncFinish(){
 if(!id)return
 if(contactMode)barePrint=false
 if(finishOwner!==id||contactMode||room!=='print'){setWash(false);finishGesture=washStroke=null;finishOwner=id}
 const panel=$('printFinish'),fx=d.printFX||{}
 $('paperDialog').classList.toggle('bare',barePrint)
 $('bareMode').classList.toggle('on',barePrint)
 $('singleMode').classList.toggle('on',!barePrint&&!contactMode)
 panel.hidden=contactMode
 for(const [key,,,,def] of finishFields){
  const n=$('fx-'+key)
  if(n){n.value=fx[key]??def;n.nextElementSibling.textContent=n.value}
 }
 for(const k of ['all','soft']){
  const b=$('print-'+k),on=!!fx.emulsion?.[k]
  b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))
 }
 $('washUndo').disabled=!fx.emulsion?.strokes?.length
 $('fxReset').disabled=!d.printFX
 $('fxDot').hidden=!hasFinish(d.printFX)
}
function setFinish(fx,old,label){
 if(!active()||busy)return
 d={...d}
 if(Object.keys(fx).length)d.printFX=fx
 else delete d.printFX
 active().d=d
 if(old){
  if(JSON.stringify(old.printFX)!==JSON.stringify(d.printFX))commit(label,old)
  stageChange();panelStale=true
 }
}
function printSwitch(k){
 if(!id||busy||refuseEdit())return
 if(k==='wash')return setWash(!washActive)
 const fx=copy(d.printFX||{}),em=fx.emulsion||{seed:Math.floor(Math.random()*2147483647),strokes:[]}
 if(k==='reset'){setWash(false);setFinish({},copy(d),'复位冲印质感')}
 else{
  if(k==='undo')em.strokes?.pop()
  else em[k]=!em[k]
  if(!em.all&&!em.soft&&!em.strokes?.length)delete fx.emulsion
  else fx.emulsion=em
  setFinish(fx,copy(d),'冲印 · 乳剂')
 }
 layoutPage()
}
function visibleImageRect(s){
 const w=Math.min(s.iw,s.cw),h=Math.min(s.ih,s.ch)
 return [s.left+(s.iw-w)/2,s.top+(s.ih-h)/2,w,h]
}
function bindFinish(){
 const panel=$('printFinish')
 panel.ontoggle=()=>{if(!panel.open)setWash(false)}
 for(const [key,title,min,max,base,step=1] of finishFields){
  const n=el('label','<span>'+title+'</span><input id="fx-'+key+'" type=range aria-label="'+title+'" min="'+min+'" max="'+max+'" step="'+step+'"><output></output>')
  $(['vCenter','vFeather','paperEV','paperContrast','paperWarm'].includes(key)?'finishFine':'finishMain').append(n)
  const field=n.querySelector('input')
  field.oninput=e=>{
   if(!id||busy||protectedPhoto()){e.stopPropagation();syncFinish();return}
   if(!finishGesture)finishGesture={id,before:copy(d)}
   const fx={...d.printFX,[key]:+field.value}
   if(fx[key]===base)delete fx[key]
   field.nextElementSibling.textContent=field.value
   setFinish(fx)
  }
  field.onchange=()=>{
   if(finishGesture?.id===id)setFinish(d.printFX||{},finishGesture.before,'冲印 · '+title)
   finishGesture=null
  }
  field.ondblclick=()=>{field.value=base;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}))}
 }
 const c=$('pageCanvas')
 const pos=e=>{
  const r=c.getBoundingClientRect(),[x,y,w,h]=finishRect
  return [((e.clientX-r.left)*c.width/r.width-x)/w,((e.clientY-r.top)*c.height/r.height-y)/h].map(v=>+v.toFixed(5))
 }
 c.addEventListener('pointerdown',e=>{
  if(room!=='print'||!washActive||!finishRect||e.button!==0||washStroke||contactMode||printSource!==id)return
  e.stopImmediatePropagation();e.preventDefault()
  const p=pos(e)
  if(p.some(v=>v<0||v>1)||refuseEdit())return
  const fx=copy(d.printFX||{}),em=fx.emulsion??={seed:Math.floor(Math.random()*2147483647)}
  const stroke={pts:[p],r:9,soft:96,flow:.86,v:1}
  ;(em.strokes??=[]).push(stroke)
  washStroke={id,key:e.pointerId,stroke,old:copy(d)}
  c.setPointerCapture(e.pointerId);setFinish(fx);layoutPage(true)
 },true)
 c.addEventListener('pointermove',e=>{
  if(washStroke?.key!==e.pointerId||washStroke.id!==id)return
  const pts=washStroke.stroke.pts,p=pos(e).map(v=>cap(v,0,1)),a=pts.at(-1)
  if(Math.hypot(a[0]-p[0],a[1]-p[1])<.003)return
  pts.push(p);queuePaperInput({target:{type:'range'}})
 },true)
 const end=e=>{
  if(washStroke?.key!==e.pointerId)return
  const a=washStroke;washStroke=null
  if(a.id!==id)return
  setFinish(d.printFX,a.old,'冲印 · 涂显影液');finishPaperInput()
 }
 for(const type of ['pointerup','lostpointercapture','pointercancel'])c.addEventListener(type,end,true)
}

// Keep drag feedback synchronous. An idle proof then runs through the same
// 16-bit kernel as a file export on a separate worker, with a stale-frame guard.
let silverTile
function dressPrint(ctx,fx,[x,y,w,h],proof=false){
 const scale=ctx.getTransform().a
 if(proof){
  clearTimeout(finishTimer);finishSerial++;finishTarget=null
  finishRect=[x,y,w,h].map(v=>v*scale)
 }
 if(!hasFinish(fx)||w<=0||h<=0)return
 const em=fx.emulsion||{}
 ctx.save();ctx.translate(x,y);ctx.scale(w,h)
 ctx.beginPath();ctx.rect(0,0,1,1);ctx.clip()
 if(proof){
  const c=ctx.canvas,serial=finishSerial,key=id
  const factor=Math.min(1,1820/Math.max(...finishRect.slice(2)))
  const sample=document.createElement('canvas'),sw=sample.width=Math.max(1,Math.round(w*scale*factor)),sh=sample.height=Math.max(1,Math.round(h*scale*factor))
  sample.getContext('2d').drawImage(c,...finishRect,0,0,sw,sh)
  if(em.soft||fx.glow||fx.paperEV||fx.paperContrast){
   ctx.save();ctx.filter='brightness('+2**(-(fx.paperEV||0)/2.2)+') contrast('+(1+(fx.paperContrast||0)*.0045)+') blur('+(em.soft?Math.max(w,h)*scale/435:0)+'px)'
   ctx.drawImage(sample,0,0,1,1);ctx.restore()
   if(fx.glow){
    ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=fx.glow*.006;ctx.filter='brightness(.86) contrast(2.4) blur('+Math.max(w,h)*scale*.016+'px)';ctx.drawImage(sample,0,0,1,1);ctx.restore()
   }
  }
  finishTarget={serial,c,rect:finishRect,key}
  finishTimer=setTimeout(()=>{
   if(serial!==finishSerial||key!==id||!c.isConnected||!['print','output'].includes(room))return
   sample.toBlob(blob=>{
    if(!blob||serial!==finishSerial)return
    const reader=new FileReader()
    reader.onload=()=>{if(serial===finishSerial&&id===key)send({op:'finishProof',serial,id:key,fx,image:reader.result.split(',')[1]})}
    reader.readAsDataURL(blob)
   },'image/jpeg',.98)
  },135)
 }
 if(fx.fade){ctx.fillStyle='rgba(195,174,144,'+fx.fade*.0025+')';ctx.fillRect(0,0,1,1)}
 if(fx.paperWarm){ctx.fillStyle='rgba('+(fx.paperWarm>0?'255,155,44,':'40,155,255,')+Math.abs(fx.paperWarm)*.001+')';ctx.fillRect(0,0,1,1)}
 if(fx.vignette){
  const g=ctx.createRadialGradient(.5,.5,0,.5,.5,Math.SQRT1_2)
  const feather=1.6*2**((50-(fx.vFeather??50))/39),center=((fx.vCenter??50)-50)*.012
  for(let i=0;i<=24;i++){
   const radius=cap((2*(i/24)**2-center)/(1-center*.5),0,2)
   g.addColorStop(i/24,'rgba('+(fx.vignette>0?'0,0,0,':'255,255,255,')+Math.min(1,radius**feather*Math.abs(fx.vignette)*.002*2**(1.6-feather))+')')
  }
  ctx.fillStyle=g;ctx.fillRect(0,0,1,1)
 }
 if(fx.grain||em.all){
  if(!silverTile){
   const c=silverTile=document.createElement('canvas');c.width=c.height=160
   const t=c.getContext('2d'),im=t.createImageData(160,160)
   let seed=27
   for(let i=0;i<im.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;im.data.fill(seed>>>24,i,i+3);im.data[i+3]=255}
   t.putImageData(im,0,0)
  }
  ctx.save();ctx.globalCompositeOperation='overlay';ctx.globalAlpha=Math.min(.48,(fx.grain||0)*.0035+(em.all?.08:0));ctx.scale(1/(scale*w),1/(scale*h));ctx.fillStyle=ctx.createPattern(silverTile,'repeat');ctx.fillRect(0,0,w*scale,h*scale);ctx.restore()
 }
 ctx.globalCompositeOperation='screen'
 if(em.all){
  const g=ctx.createLinearGradient(0,0,.24,0)
  g.addColorStop(0,'#f5772688');g.addColorStop(1,'#ff994400');ctx.fillStyle=g;ctx.fillRect(0,0,1,1)
 }
 for(const s of em.strokes||[]){
  ctx.lineWidth=s.r*.015;ctx.lineCap=ctx.lineJoin='round';ctx.strokeStyle='#ff5a1238'
  ctx.beginPath();ctx.moveTo(...s.pts[0]);ctx.lineTo(s.pts[0][0]+.001,s.pts[0][1])
  for(const p of s.pts)ctx.lineTo(...p)
  ctx.stroke()
 }
 ctx.restore()
}
function proofComplete(v){
 const t=finishTarget
 if(!t||t.serial!==v.finishSerial||t.key!==id||v.id!==id||!t.c.isConnected)return
 if(v.failed)return toast('冲印预览暂时使用快速模式')
 const image=new Image()
 image.onload=()=>{
  if(finishTarget!==t||t.key!==id||!t.c.isConnected)return
  const ctx=t.c.getContext('2d')
  ctx.save();ctx.resetTransform();ctx.drawImage(image,...t.rect);ctx.restore()
  t.c.dataset.proof=String(t.serial)
 }
 image.src='data:image/jpeg;base64,'+v.image
}
function outputFinish(s){
 const fx=active()?.d.printFX,c=$('outputFinish')
 c.hidden=true
 if(printMode||room!=='output'||!hasFinish(fx)||!usable(s)||$('fmt').value==='copy')return
 c.width=s.naturalWidth||s.width;c.height=s.naturalHeight||s.height
 const ctx=c.getContext('2d');ctx.drawImage(s,0,0)
 dressPrint(ctx,fx,[0,0,c.width,c.height],true);c.hidden=false
}
