// Editing a pad is a single reversible gesture. Keep the scene analysis out
// of the saved settings: every frame in a roll measures its own light and skin.
const padChoices=[
 ['neutral','标准','#b7b2ac'],['auto','自适应','#daa96b'],['rose','玫瑰','#e18c9a'],
 ['amber','琥珀','#d88c47'],['gold','金黄','#f0c769'],['cool','冷调','#819fcc'],
 ['lush','浓郁','#6eae9d'],['pearl','珍珠','#d4c9e8'],['cinema','电影','#739fa9'],['mono','银盐','#999999']
]
const padTextures=[['standard','标准'],['skin','柔肤'],['glow','光晕'],['film','胶片']]
let padPage=stored('palette.tab',false),padSerial=0,padOpen=stored('palette.open',true),padGesture=null
const padShared=()=>panel===1&&wholeScope()
const padActive=()=>padShared()?currentStyle()?.params?.palette:d.palette
const padValue=()=>({style:'neutral',tone:0,color:0,strength:80,texture:'standard',depth:60,grain:false,...padActive()})
function padSelect(on,stock){
 padPage=on;storeLocal('palette.tab',on)
 if(!on){stockGroup=stock;storeLocal('stockTab',stock)}
 showPanel();$('inspector').scrollTop=0;glide($('tonePad')||$('filmRack')||document.querySelector('.styleChoices'))
}
function padRoll(spec){
 const base=currentStyle()
 if(!base&&!spec)return null
 const look=base?copy(base):{name:'调色板',index:0,filmGroup:false,base:{},params:{},mix:100,tune:{}}
 for(const ref of [look.params,look.base]){
  if(spec)ref.palette=spec
  else delete ref.palette
 }
 return Object.keys(look.params).length?look:null
}
function padWrite(spec,title,gesture=false){
 if(styleSaving||!padShared()&&refuseEdit())return
 if(padShared()){
  const look=padRoll(spec)
  styleDraft={folder:frameFolder(active()),look}
  updateStyleButtons()
  if(!gesture){settleStyle();refreshPad()}
 }else{
  if(!gesture){
   if(spec)update(title,{palette:spec})
   else resetBlock('调色板',['palette'])
   scheduleStripLooks(80);return
  }
  d={...d,palette:spec}
 }
 if(gesture){refreshPad();scheduleQuick()}
}
function padChoose(key,value){
 let v=padValue()
 if(key==='style'&&value==='neutral')return padWrite(null,'调色板')
 if(key==='grain')value=!v.grain
 if(key==='style'&&!padActive())v.texture=value==='mono'?'standard':'film'
 if(key==='style'&&value==='auto'){v.tone=0;v.color=0;v.strength=82}
 if(key==='texture'&&value!=='standard'&&!v.depth)v.depth=60
 if(key==='texture'&&value==='standard')v.grain=false
 v[key]=value
 padWrite(v,key==='style'?'摄影风格':'照片质感')
}
function padStart(){
 if(!id||styleSaving||!padShared()&&refuseEdit())return false
 if(!padGesture)padGesture={key:id,old:copy(d),look:styleDraft?copy(styleDraft):null,roll:padShared()}
 return true
}
function endPad(cancel=false){
 const p=padGesture;padGesture=null
 if(!p||id!==p.key)return
 if(cancel){
  if(p.roll)styleDraft=p.look
  else d=p.old
  cancelAnimationFrame(pendingFast);pendingFast=null;clearTimeout(qualityTimer)
  refreshPad();render();updateStyleButtons();return
 }
 if(p.roll)settleStyle()
 else{finishDrag('调色板',p.old);scheduleStripLooks(80)}
}
function padProofs(){
 const host=$('tonePad'),record=active()
 if(!host||!record||host.hidden)return
 const spec=Object.fromEntries(['rotation','flip','ratio','crop','cx','cy'].filter(k=>d[k]!=null).map(k=>[k,d[k]]))
 const key=JSON.stringify(spec)
 if(record.padProof?.key===key){paintProofs(record.padProof);return}
 if(record._requestedPad===key&&record._padSerial===padSerial)return
 record._requestedPad=key;record._padSerial=++padSerial
 send({op:'paletteProof',d:spec,id,serial:padSerial})
}
function padReceive(v){
 const f=recordsById.get(v.paletteProof)
 if(!f||v.serial!==f._padSerial)return
 const key=f._requestedPad;f._requestedPad=null
 if(v.failedProof)return
 f.padProof={key,proofs:v.proofs,chips:v.chips}
 if(v.paletteProof===id)paintProofs(f.padProof)
 if(!padProofCache.includes(f))padProofCache.push(f)
 if(padProofCache.length>7)delete padProofCache.shift().padProof
}
const padProofCache=[]
function paintProofs(data){
 const el=$('tonePad');if(!el)return
 for(const n of el.querySelectorAll('[data-look] img')){
  const src=data.proofs[n.parentNode.dataset.look]
  if(src&&n.getAttribute('src')!==src)n.src=src
 }
 const chips=el.querySelector('.sceneColors')
 chips.replaceChildren()
 for(const color of data.chips){
  const n=document.createElement('i');n.style.backgroundColor=color;chips.append(n)
 }
 const colors=data.chips
 if(colors.length)el.style.setProperty('--scene',colors.at(Math.floor(colors.length*.64)))
}
function refreshPad(){
 const el=$('tonePad')
 if(!el)return
 const v=padValue(),btn=el.querySelector('[data-look="'+v.style+'"]')
 const signed=x=>x>0?'+'+x:String(x)
 el.style.setProperty('--look',padChoices.find(x=>x[0]===v.style)?.[2]||'#dbb780')
 el.style.setProperty('--xx',(50+v.color*.5)+'%');el.style.setProperty('--yy',(50-v.tone*.5)+'%')
 el.classList.toggle('monoPad',v.style==='mono')
 el.classList.toggle('hasGrade',!!padActive())
 for(const n of el.querySelectorAll('[data-look],[data-texture],.silver')){
  const on=n.dataset.look?v.style===n.dataset.look:n.dataset.texture?v.texture===n.dataset.texture:v.grain
  n.classList.toggle('on',on);n.setAttribute('aria-pressed',String(on))
 }
 for(const key of ['tone','color','strength','depth']){
  const val=v[key]
  el.querySelector('[data-value="'+key+'"]').textContent=key==='tone'||key==='color'?signed(val):val
  const slider=el.querySelector('[data-level="'+key+'"]')
  if(slider)slider.value=val
 }
 el.querySelector('.padDepth').hidden=v.texture==='standard'
 el.querySelector('.padField').setAttribute('aria-label',($('language').value==='en'?'Tone / Color ':'色调 / 颜色 ')+v.tone+' / '+v.color)
 if(btn&&!padGesture){
  const row=btn.parentNode
  if(btn.offsetLeft<row.scrollLeft||btn.offsetLeft+btn.offsetWidth>row.scrollLeft+row.clientWidth)
   row.scrollTo({left:btn.offsetLeft-(row.clientWidth-btn.offsetWidth)/2,behavior:reduced()?'instant':'smooth'})
 }
}
function createPad(a,basic){
 const host=el('section','')
 host.id='tonePad';host.className='tonePad'
 const thumb=active().thumb?'/'+id+'-hd.jpg':''
 const intensity=(key,label)=>'<label class="padRange '+(key==='depth'?'padDepth':'')+'"><span>'+label+'</span><input id="pad_'+key+'" data-level="'+key+'" type="range" min="0" max="100" step="1" aria-label="'+label+'"><output data-value="'+key+'"></output></label>'
 host.innerHTML='<div class="row padHead"><button class="padToggle" aria-expanded="true">'+ic('palette')+'<b>调色板</b>'+(basic?ic('chevron-down'):'')+'</button><span class="sceneColors" title="原片代表色"></span><button class="autoStyle" title="一键调色">'+ic('sparkles')+'一键调色</button></div>'+
 '<div class="padTools"><div class="padLooks">'+padChoices.map(([key,name,color])=>'<button data-look="'+key+'" style="--wash:'+color+'" title="'+name+'"><img alt="" draggable="false" '+(thumb?'src="'+thumb+'"':'')+'><span>'+name+'</span></button>').join('')+'</div>'+
 '<div class="padNumbers"><span>色调</span><output data-value="tone"></output><i></i><span>颜色</span><output data-value="color"></output></div>'+
 '<div tabindex="0" role="group" class="padField" title="左右调整颜色，上下调整色调"><div class="padPlot"><i></i></div></div>'+
 intensity('strength','强度')+'<div class="padTextures">'+padTextures.map(([key,label])=>'<button data-texture="'+key+'">'+label+'</button>').join('')+'<button class="silver" aria-label="颗粒" title="颗粒"><i></i></button></div>'+intensity('depth','质感')+'</div>'
 if(basic)a.querySelector('.quickTone').after(host)
 else a.querySelector('.styleFamily').after(host)
 const toggle=host.querySelector('.padToggle'),tools=host.querySelector('.padTools')
 const collapse=()=>{
  tools.hidden=basic&&!padOpen;toggle.setAttribute('aria-expanded',String(!tools.hidden))
  if(!tools.hidden)padProofs()
 }
 if(basic)toggle.onclick=()=>{padOpen=!padOpen;storeLocal('palette.open',padOpen);collapse();if(padOpen)refreshPad()}
 else{toggle.tabIndex=-1;toggle.style.pointerEvents='none'}
 host.querySelector('.autoStyle').onclick=()=>padChoose('style','auto')
 restoreButton(host.querySelector('.padHead'),'调色板',()=>padWrite(null,'调色板'))
 for(const n of host.querySelectorAll('[data-look]'))n.onclick=()=>padChoose('style',n.dataset.look)
 for(const n of host.querySelectorAll('[data-texture]'))n.onclick=()=>padChoose('texture',n.dataset.texture)
 host.querySelector('.silver').onclick=()=>padChoose('grain')
 const looks=host.querySelector('.padLooks')
 looks.onwheel=e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&looks.scrollWidth>looks.clientWidth){e.preventDefault();looks.scrollLeft+=e.deltaY}}
 let slide
 looks.onpointerdown=e=>{if(e.pointerType==='mouse'&&e.button===0)slide=[e.clientX,looks.scrollLeft]}
 looks.onpointermove=e=>{if(!slide||!e.buttons)return
  if(Math.abs(e.clientX-slide[0])>4){looks.setPointerCapture(e.pointerId);looks.scrollLeft=slide[1]+slide[0]-e.clientX}
 }
 looks.onpointerup=looks.onpointercancel=()=>slide=null
 for(const s of host.querySelectorAll('[data-level]')){
  s.onpointerdown=()=>padStart()
  s.oninput=()=>{if(padStart())padWrite({...padValue(),[s.dataset.level]:+s.value},'',true)}
  s.onchange=s.onblur=s.onpointerup=()=>endPad()
  s.onpointercancel=()=>endPad(true)
 }
 const plane=host.querySelector('.padField')
 const write=(tone,color,gesture)=>padWrite({...padValue(),...(!padActive()?{texture:'film'}:{}),tone:cap(Math.round(tone),-100,100),color:cap(Math.round(color),-100,100)},'调色板',gesture)
 const move=e=>{
  if(!padGesture||!plane.hasPointerCapture(e.pointerId))return
  const r=getBox(plane.querySelector('.padPlot'))
  write((.5-(e.clientY-r.y)/r.height)*200,((e.clientX-r.x)/r.width-.5)*200,true)
 }
 plane.onpointerdown=e=>{if(e.button!==0||!padStart())return;e.preventDefault();plane.focus({preventScroll:true});plane.setPointerCapture(e.pointerId);move(e)}
 plane.onpointermove=move
 plane.onpointerup=e=>{move(e);endPad()}
 plane.onpointercancel=()=>endPad(true);plane.onlostpointercapture=()=>endPad()
 plane.ondblclick=()=>write(0,0,false)
 plane.onkeydown=e=>{
  if(e.key==='Escape'){endPad(true);return}
  const inc=e.shiftKey?10:1,step={ArrowLeft:[0,-inc],ArrowRight:[0,inc],ArrowUp:[inc,0],ArrowDown:[-inc,0]}[e.key]
  if(step){e.preventDefault();e.stopPropagation();if(padStart())write(padValue().tone+step[0],padValue().color+step[1],true)}
 }
 plane.onkeyup=plane.onblur=()=>endPad()
 collapse();refreshPad()
}

