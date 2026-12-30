// The form owns the export range. The film and print are its visible controls.
let sealClock=0,sealAt=0,sealFinish=0
function syncOutputThumb(){
 if(room!=='output'||!id)return
 const c=$('scopeChoices').querySelector('canvas'),ctx=c.getContext('2d')
 const s=sheetVisible()&&printSource===id?pageSource:sampleBuffer?.id===id?transferSurface():preparedPhoto(active())
 const key=JSON.stringify([id,printMode,$('fmt').value,active()?.d.printFX])
 if(c._frame===s&&c._key===id&&c._settings===key)return
 c._settings=key;outputFinish(s)
 c._frame=s;c._key=id
 ctx.fillStyle='#242221';ctx.fillRect(0,0,c.width,c.height)
 if(!usable(s))return
 const w=s.naturalWidth||s.width,h=s.naturalHeight||s.height,k=Math.max(c.width/w,c.height/h)
 ctx.imageSmoothingQuality='high';ctx.drawImage(s,(c.width-w*k)/2,(c.height-h*k)/2,w*k,h*k)
}
function selectRange(key){
 const r=$('range')
 if(busy||![...r.options].some(o=>o.value===key))return
 resetDelivery();r.value=key;r.dispatchEvent(new Event('change'))
}
function syncOutputChoices(n){
 const r=$('range'),available=[...r.options].map(o=>o.value),contact=printMode&&contactMode
 $('scopeChoices').hidden=isBack
 for(const b of $('export').querySelectorAll('[data-range]')){
  b.hidden=!available.includes(b.dataset.range)
  b.setAttribute('aria-pressed',String(b.dataset.range===r.value))
  b.disabled=busy
 }
 $('scopeMore').hidden=isBack||!available.some(v=>['checked','all'].includes(v))
 txt('scopeTotal',String(exportRoll().length))
 $('scopeMore').firstElementChild.textContent=menuLang('已选','Selected')+' · '+checked.size
 $('mountRow').hidden=!printMode||contact
 $('saveOptions').hidden=contact||isBack
 const mounting=printMode&&!contact&&$('mountPaper').checked
 if(mounting!==document.body.classList.contains('mountedPrint')){document.body.classList.toggle('mountedPrint',mounting);placePaper()}
 queueWings()
 const gps=$('keepExif').checked&&$('keepGPS').checked&&!$('exifrow').hidden
 $('saveOptions').firstElementChild.textContent=menuLang('命名与拍摄信息','File & metadata')+(gps?'   ·   GPS':'')
 $('export').classList.toggle('printSetup',printMode)
 $('export').classList.toggle('customSetup',!printMode&&(gradeIndex===3||isBack))
 $('export').querySelector('.gradeInfo').hidden=!printMode&&gradeIndex===3
 $('simpleSummary').hidden=true
 syncOutputThumb()
 if(!busy&&document.body.classList.contains('delivering')&&delivery?.done&&delivery.photo!==id)resetDelivery()
}
function mountedDetails(){
 if(contactMode||!layoutKey||!$('mountPaper').checked)return
 const size=deckSheet(active(),aspect(pageSource)||1.5)
 const px=[size.W,size.H].map(v=>Math.round(v*layoutKey.dpi/25.4)),pad=Math.max(12,Math.round(Math.min(...px)*.085))
 txt('purpose',px.map(v=>v+2*pad).join(' × ')+' px  ·  '+layoutKey.dpi+' PPI')
}
function positionDelivery(){
 const seal=$('deliverySeal')
 if(!seal||seal.hidden||room!=='output')return
 const rect=folio?.shown?getBox(folio.live):focusBox(false,sheetVisible())?.box||getBox(canvas),area=getBox(canvas)
 seal.style.left=Math.round(cap(rect.x+rect.width-28,area.left+5,area.right-57))+'px'
 seal.style.top=Math.round(cap(rect.y+rect.height-28,area.top+5,area.bottom-57))+'px'
}
function resetDelivery(){
 releaseFolio()
 clearTimeout(sealClock);clearTimeout(sealFinish)
 const seal=$('deliverySeal');if(!seal)return
 seal.hidden=true;seal.className=''
 document.body.classList.remove('delivering')
 for(const n of document.querySelectorAll('.fanCard'))if(n._pack){n._pack.cancel();n._pack=null}
 if(room==='output')queueWings()
}
function stackDelivery(){
 if(room!=='output')return
 resetDelivery();endFlight()
 const seal=$('deliverySeal'),page=focusBox(false,sheetVisible())?.box||getBox(canvas)
 delivery.photo=id;delivery.fraction=0;sealAt=performance.now()
 document.body.classList.add('delivering')
 for(const n of document.querySelectorAll('.fanCard[data-key]:not([hidden])')){
  const box=getBox(n.parentElement),old=getComputedStyle(n).transform
  const x=centerX(page)-box.left-n.offsetWidth*.5,y=centerY(page)-box.top-n.offsetHeight*.5
  const index=[...n.parentElement.children].indexOf(n)
  const k=Math.min(1,page.width/n.offsetWidth,page.height/n.offsetHeight)*.96
  n._sweep?.cancel()
  n._pack=n.animate([{transform:old,opacity:1},{transform:'translate3d('+x+'px,'+y+'px,0) rotateZ(0deg) scale('+k+')',opacity:0}],{duration:reduced()?0:485*motionFactor(),delay:reduced()?0:Math.min(120,index*18)*motionFactor(),fill:'both',easing:routeCurve})
 }
 mountFolio(delivery)
 seal.hidden=false;seal.className='running';seal.setAttribute('aria-label',menuLang('查看导出进度','View progress'))
 seal.style.setProperty('--completion','0')
 seal.lastElementChild.textContent='0%'
 seal.title=menuLang('查看导出进度','View progress')
 positionDelivery()
 if(!reduced())seal.animate([{opacity:0,scale:'.62'},{opacity:1,scale:'1'}],{duration:280*motionFactor(),delay:190*motionFactor(),fill:'backwards',easing:travelEase})
}
function deliveryUpdate(v,r){
 const seal=$('deliverySeal')
 if(!seal||seal.hidden)return
 advanceFolio(v,r)
 const bar=$('receiptBar')
 const fraction=v.done&&count&&!failed&&!v.cancelled?1:bar.hasAttribute('value')?bar.value/Math.max(1,bar.max):0
 r.fraction=Math.max(r.fraction||0,cap(fraction))
 seal.style.setProperty('--completion',String(100*r.fraction))
 seal.lastElementChild.textContent=Math.floor(100*r.fraction)+'%'
 seal.title=$('receiptTitle').textContent+' · '+$('receiptStep').textContent
 if(!v.done)return
 const success=!v.cancelled&&!failed&&count===r.n
 clearTimeout(sealClock)
 sealClock=setTimeout(()=>{
  if(delivery!==r||seal.hidden)return
  seal.className=success?'succeeded':'interrupted'
  seal.setAttribute('aria-label',seal.title)
  if(!success)toast($('receiptTitle').textContent+' · '+menuLang('查看详情','Details'))
  sealFinish=setTimeout(()=>{
   if(delivery!==r||seal.hidden)return
   if(success&&folio)return presentFolio()
   releaseFolio()
   if(reduced())return resetDelivery()
   const fade=seal.animate([{opacity:1},{opacity:0}],{duration:200,easing:travelEase})
   
   for(const n of document.querySelectorAll('.fanCard'))if(n._pack){
    const a=n._pack
    a.onfinish=()=>{if(n._pack===a){n._pack=null;a.cancel();queueWings()}}
    a.reverse()
   }
   document.body.classList.remove('delivering')
   fade.onfinish=()=>{if(delivery===r){seal.hidden=true;queueWings()}}
  },success?(reduced()?0:790*motionFactor()):2350)
 },reduced()?0:Math.max(210,590*motionFactor()-(performance.now()-sealAt)))
}
function outputReady(){
 for(const b of $('export').querySelectorAll('[data-range]'))b.onclick=()=>selectRange(b.dataset.range)
 $('saveOptions').append($('summary'))
 $('export').addEventListener('change',()=>{if(!busy&&delivery?.done)resetDelivery()})
 $('dest').title=menuLang('更改保存位置','Change destination')
 window.addEventListener('resize',()=>requestAnimationFrame(positionDelivery))
}
