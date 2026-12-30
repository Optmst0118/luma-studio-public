const motionFactor=()=>Number($('motionSpeed').value)||1
let settingsPage='general'
function preferencesPage(page){
 settingsPage=page
 if(page==='storage')send({op:'vaultStatus'})
 for(const button of document.querySelectorAll('.prefNav button')){
  const on=button.dataset.section===page
  button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on))
  const section=$(button.dataset.section+'Prefs');section.hidden=!on
  if(on){section.parentNode.scrollTop=0;glide(section)}
 }
 if(page!=='cloud')$('apiSecret').value=''
}
function openPreferences(page=settingsPage){
 $('prefNames').replaceChildren(...Array.from($('naming').options,o=>o.cloneNode(true)))
 $('prefNames').value=$('naming').value
 $('prefGrade').value=gradeIndex;$('prefCapture').checked=$('capture').checked
 $('pairPref').checked=$('pairRaw').checked
 txt('prefDestination',dest)
 preferencesPage(page)
 if(!$('preferencesDialog').open){
  showAction($('preferencesDialog'),false)
  $('preferencesDialog').querySelector('.prefNav .on').focus({preventScroll:true})
 }
}
function initWorkspace(){
 const density=()=>document.body.dataset.density=$('density').value
 $('density').onchange=density;density()
 initPairs();$('fanCount').onchange=()=>{queueWings();deferPreferences()}
 $('prefNames').onchange=e=>{$('naming').value=e.target.value;if(room==='output')summary()}
 $('prefCapture').onchange=e=>{$('capture').checked=e.target.checked;if(room==='output')summary()}
 $('prefGrade').onchange=e=>{
  if(isBack)return
  const n=+e.target.value
  setGrade(n)
 }
 $('wrapFrames').onchange=queueWings
 $('preferencesDialog').onclose=()=>{
  $('apiSecret').value='';savePreferences();queueWings()
  if($('netForm'))drawOnline($('netForm'),false)
  if($('textStudio').open)drawOnline($('textForm'),true)
 }
 initOnline()
}
function autoLight(color=false){
 if(!id||aiMode||!sampleBuffer||renderedId!==id||seq!==ticket)return toast('请等待预览完成')
 const src=$('orig')._pixels||sampleBuffer.bytes
 const rgb=[0,0,0],ys=[]
 const stride=4*Math.max(1,Math.floor(src.length/96000))
 for(let i=0;i<src.length;i+=stride){
  const y=(.229*src[i]+.692*src[i+1]+.079*src[i+2])/65535
  if(y<.025||y>.975)continue
  if(color&&Math.max(src[i],src[i+1],src[i+2])-Math.min(src[i],src[i+1],src[i+2])>11500)continue
  ys.push(y);for(let j=0;j<3;j++)rgb[j]+=src[i+j]/65535
 }
 if(ys.length<15)return toast('画面中可用的中性样本不足')
 if(color){
  const warm=cap(Math.round(Math.log2((rgb[2]+.001)/(rgb[0]+.001))*203),-48,48)
  const tint=cap(Math.round(Math.log2((rgb[1]*2+.001)/(rgb[0]+rgb[2]+.001))*320),-42,42)
  update('自动白平衡',{warm,tint})
 }else{
  ys.sort((a,b)=>a-b)
  const q=n=>ys[Math.floor(n*ys.length)]
  const ev=Math.round(cap(Math.log2(.46/q(.5))*1.65,-1.2,1.3)*20)/20
  const shadow=Math.round(cap((.18-q(.1))*160,-20,32))
  const high=Math.round(cap((.86-q(.96))*230-Math.max(ev,0)*15,-48,15))
  update('自动光线',{ev,shadow,high})
 }
}
function basicQuick(a){
 if(panel!==0)return
 const row=el('div','<button onclick="autoLight()">'+ic('sun')+'自动光线</button><button onclick="autoLight(true)">'+ic('pipette')+'自动白平衡</button>')
 row.className='quickTone';a.prepend(row);installToning(a)
 for(const slider of a.querySelectorAll('[data-s$=Hue]')){
  slider.style.setProperty('--track','linear-gradient(90deg,#d86c69,#ddc681,#80bf80,#75bfca,#7898db,#b080ca,#d86c69)')
 }
 for(const slider of a.querySelectorAll('[data-s$=Chroma]')){
  const key=slider.dataset.s.replace('Chroma','Hue')
  const hue=a.querySelector('[data-s="'+key+'"] [type=range]')
  if(hue){const sync=()=>slider.style.setProperty('--track','linear-gradient(90deg,#777,hsl('+hue.value+' 78% 65%))');sync();hue.addEventListener('input',sync)}
 }
}

let activeZone='sh'
function installToning(a){
 const header=a.querySelector('[data-s=shHue]')?.parentElement
 if(!header)return
 const group=el('div','')
 group.className='wheels'
 header.querySelector('summary').after(group)
 const fields=k=>a.querySelector('[data-s="'+k+'"]')
 const zones=[['sh','暗部'],['md','中间调'],['hi','高光']]
 const select=key=>{
  activeZone=key
  for(const [k] of zones){
   const b=group.querySelector('[data-zone="'+k+'"]')
   b?.setAttribute('aria-pressed',String(k===key))
   for(const name of ['Hue','Chroma'])fields(k+name).hidden=k!==key
  }
 }
 for(const [key,name] of zones){
  const b=el('button','<i><em></em></i><span>'+name+'</span>')
  b.dataset.zone=key;b.setAttribute('aria-label',name)
  b.onclick=()=>select(key);b.title=name+' · 拖动调色，双击重置'
  group.append(b)
  const disc=b.firstElementChild,knob=disc.firstElementChild
  const hue=fields(key+'Hue'),sat=fields(key+'Chroma')
  const h=hue.querySelector('input'),s=sat.querySelector('input')
  let gesture
  const refresh=()=>{
   const rad=+h.value*Math.PI/180
   knob.style.left=(50+Math.sin(rad)*s.value*.456)+'%'
   knob.style.top=(50-Math.cos(rad)*s.value*.456)+'%'
   knob.style.background='hsl('+h.value+' '+s.value+'% 65%)'
  }
  for(const row of [hue,sat]){
   row.addEventListener('input',refresh);row.addEventListener('change',refresh)
   row.addEventListener('dblclick',refresh)
   row.querySelector('.resetOne')?.addEventListener('click',refresh)
  }
  refresh()
  const track=e=>{
   if(!gesture||gesture.id!==e.pointerId)return
   const x=e.clientX-gesture.x,y=e.clientY-gesture.y
   const amount=Math.round(cap(Math.hypot(x,y)/gesture.radius)*100)
   const angle=amount?(Math.round(Math.atan2(x,-y)*180/Math.PI)+360)%360:+h.value
   if(+h.value===angle&&+s.value===amount)return
   for(const [row,value] of [[hue,angle],[sat,amount]]){
    d[row.dataset.s]=value
    for(const input of row.querySelectorAll('input'))input.value=value
    row.repaint()
   }
   refresh();sat.style.setProperty('--track','linear-gradient(90deg,#777,hsl('+angle+' 78% 65%))')
   txt('stepInfo',name+'  '+angle+'°  ·  '+amount+'%')
   if(!gesture.raf)gesture.raf=requestAnimationFrame(()=>{
    if(!gesture)return
    gesture.raf=0;stageChange();scheduleQuick()
   })
  }
  disc.onpointerdown=e=>{
   if(e.button||!e.isPrimary||gesture)return
   const r=disc.getBoundingClientRect()
   select(key);disc.setPointerCapture(e.pointerId)
   gesture={id:e.pointerId,x:r.x+r.width/2,y:r.y+r.height/2,radius:r.width*.456,old:copy(d),sx:e.clientX,sy:e.clientY}
  }
  disc.onpointermove=e=>{
   if(!gesture||Math.hypot(e.clientX-gesture.sx,e.clientY-gesture.sy)<2&&!gesture.moving)return
   gesture.moving=true;track(e)
  }
  disc.onlostpointercapture=()=>{
   if(!gesture)return
   const old=gesture.old;cancelAnimationFrame(gesture.raf);gesture=null
   finishDrag(name+' · 分级',old)
  }
  disc.ondblclick=()=>resetBlock(name,[key+'Hue',key+'Chroma'])
 }
 select(activeZone)
}
