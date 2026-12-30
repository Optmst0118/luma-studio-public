const labKeys=['film','amount','negativeEV']
function filmCard(){
 const index=d.film||0,stock=stockPairs[index]||['胶片不可用','']
 return '<div class="row sectionTitle"><b>底片色彩</b><small class=cut '+(index>0&&index<=6?'title="Andrea Volpato · CC BY-SA 4.0"':'')+'>'+esc(stock[0])+'</small></div>'+
 (!stockGroup?'<select id=stock class=wide aria-label="胶片型号" onchange="pickStock(+this.value)">'+[0,...stockIds().filter(k=>!hiddenStocks.has(k)||index===k)].map(i=>'<option value="'+i+'" '+(i===index?'selected':'')+'>'+esc(stockPairs[i][0])+'</option>').join('')+'</select>':'')+
 (index?'<div class=paperTag>'+(index<=6?'配套相纸 / 印片　':'')+'<b>'+esc(stock[1])+'</b></div>'+
 slider(['amount','混合强度',0,100,1,45])+slider(['negativeEV','底片 EV',-2,2,.05])+
 '<div class=hint>底片曝光在模拟前生效。放印与质感在冲印中调整。</div>':'')+
 '<button class="sub wide printLink" onclick="openLab()">'+ic('printer')+'相纸排版与打印</button>'
}
function pickStock(i){
 if(!i)return resetBlock('底片色彩',labKeys)
 update(stockPairs[i][0],{film:i,amount:d.amount??strengthFor(i)})
}
function statusUndo(){
 const f=active(),last=f?.undo.at(-1)?.label
 $('stepBack').disabled=!last
 $('stepBack').title=last?'撤回「'+last+'」 · Ctrl+Z':'没有可撤回的操作'
 txt('stepInfo',last||'尚未调整')
 $('stepInfo').title=last||''
}
function restoreButton(host,group,run){
 if(!host)return
 let b=el('button',ic('rotate-ccw'))
 b.className='cardReset';b.type='button';b.title='恢复默认 · '+group;b.setAttribute('aria-label',b.title)
 b.onclick=e=>{e.preventDefault();e.stopPropagation();run()}
 host.appendChild(b)
}
function resetBlock(title,keys,extra={}){
 let next=copy(d)
 for(const k of keys)delete next[k]
 Object.assign(next,extra)
 if(JSON.stringify(next)===JSON.stringify(d))return toast(title+'已是默认值')
 update('复位 · '+title,next,true)
}
function clearLook(){
 const base=d.styleBefore||{},look=presets[d.preset]?.[1]||{},next=copy(d)
 for(const k of Object.keys(look))if(next[k]===look[k]){
  if(k in base)next[k]=base[k];else delete next[k]
 }
 delete next.preset;delete next.styleBefore
 return next
}
function resetCards(a){
 let rows=a.querySelectorAll('.panel > .row'),button=(row,title,keys)=>restoreButton(row,title,()=>resetBlock(title,keys))
 if(panel===0)a.querySelectorAll('summary').forEach((s,i)=>{
  let keys=i===3?Object.keys(d).filter(k=>k.startsWith('hsl')).concat(['orange','green','blue']):groups[i][1].map(c=>c[0])
  button(s,groups[i][0],keys)
 })
 if(panel===1&&!wholeScope()){
  rows=a.querySelectorAll('.panel > .row,.styleExtra > .row')
  restoreButton(rows[0],stockGroup?'胶片':'相机风格',()=>{if(stockGroup)return pickStock(0);if(d.preset!=null)update('复位 · 相机风格',clearLook(),true)})
  button(rows[1],'底片色彩',labKeys)
  button(rows[2],'参考色彩',['ref','match','stats'])
 }
 if(panel===2&&aiTab==='device')restoreButton(rows[0],'AI 修复和选区',()=>{
  aiMode=pickRegion=whole=false;patchKey='';resetView=true
  resetBlock('AI 修复','model mix up draft genSize steps seed prompt patch px py'.split(' '),{model:-1})
 })
 if(panel===3){
  restoreButton(rows[0],'旋转与翻转',()=>{resetView=true;resetBlock('旋转与翻转',['rotation','flip'])})
  restoreButton(rows[1],'裁切和位置',()=>{resetView=true;resetBlock('裁切和位置',['ratio','crop','cx','cy'])})
 }
 if(panel===5)restoreButton(rows[0],'高动态范围',()=>{
  inspectExposure=0;overlay=-1
  resetBlock('HDR',['strength','compress','headroom','fill','synthetic','hdr','rawRecovery'],active().linearRaw||active().peak>1?{hdr:true,compress:0,fill:0}:{})
 })
 if(panel===6&&d.masks?.[maskIndex]){
  const m=d.masks[maskIndex]
  restoreButton(rows[0],'当前蒙版调整和位置 · 保留选区笔迹',()=>{
   let layers=copy(d.masks)
   layers[maskIndex]={...defaultMask(m.type),strokes:m.strokes||[],...(m.touches?{touches:m.touches}:{}),...(m.sample?{sample:m.sample}:{})}
   overlay=-1;brushSize=5;refine=erase=pickingColor=false
   update('复位 · 当前蒙版',{masks:layers})
  })
 }
 if(panel===7)restoreButton(rows[0],'所有曲线通道',()=>{channel='rgb';resetBlock('曲线',['curves'])})
}
function defaultMask(t){
 return {type:t,...(t==='face'?{skinLow:36,skinHigh:8}:{}),ev:['gain','face','person','autoSky'].includes(t)?0:['gradient','light','sky'].includes(t)?-.32:.32,boost:t==='gain'?-.25:0,level:t==='color'?18:t==='radial'?22:50,soft:t==='radial'?20:t==='face'?17:45,strokes:[]}
}
function setupLabTools(){
 restoreButton($('histInfo').parentNode,'直方图五个区域',()=>resetBlock('直方图',bands.map(x=>x[0])))
 restoreButton($('labHeading'),'相纸排版',()=>{initPage();layoutPage()})
 restoreButton($('export').querySelector('.row'),'导出参数',()=>{
  if(isBack)return
  prefs.pro={fmt:'jpg',limit:'0',quality:'95'};gradeIndex=0
  $('naming').value='smart';$('customTitle').value='';$('capture').checked=true;$('keepExif').checked=$('keepGPS').checked=true;$('range').value='one';$('mountPaper').checked=false;setGrade(0)
 })
}
const catalog=PAPER_CATALOG,papers=catalog.map(p=>p.size)
let pageSource,layoutKey,labPhoto
function initPage(){
 paperState[+contactMode]={}
 $('perPage').value='6';sheetIndex=0
 $('paper').value=contactMode?'4':'0';$('resolution').value='300';$('edge').value='3'
 $('direction').value='auto';$('coverageMode').value='fit';forgetPosition()
}
let contactMode=false,sheetIndex=0,wantSheet=false
function openLab(contact=false){
 if(styleDraft)return leaveStyle(()=>openLab(contact))
 if(contact)wantSheet=true
 if(!id)return toast('请先载入照片')
 if(busy||pendingSave)return toast('请等待当前操作完成')
 if(isBack)return toast('请在主工作区冲印')
 const special=aiMode||overlay!==-1||inspectExposure!==0
 const pending=special||!active()?.w||seq!==ticket||lastFast||!sampleBuffer
 const surface=pending?developedPhoto(active())||preparedPhoto(active()):proofSource()
 if(pending){
  aiMode=false;overlay=-1;inspectExposure=0
  if(special||seq===ticket||lastFast||room==='roll'&&resetView){clearTimeout(rollRenderTimer);render()}
  if(!surface){labPhoto=id;$('labButton').classList.add('waiting');return}
 }
 labPhoto=null;$('labButton').classList.remove('waiting')
 const switching=room==='print'&&printSource!==id
 loadNote(id);refreshProof=pending;pageSource=surface
 reelSource=null;printSource=id;goRoom('print');$('paperDialog').show()
 if(switching)revealPhoto($('pageCanvas'))
 if(wantSheet){wantSheet=false;setSheet(true)}else if(startBatch){startBatch=false;if(contactMode)setSheet(false);layoutPage()}else layoutPage()
}
let paperVeil=null
function fadePaper(){
 const page=$('pageCanvas')
 paperVeil?.remove();paperVeil=null
 if(reduced()||contactMode||page.dataset.frame!==id||flight&&!flight.handing||!page.width)return
 const old=captureSurface(page,getBox(page))
 if(!old)return
 paperVeil=old;old.style.zIndex=12
 const fade=old.animate([{opacity:1},{opacity:0}],{duration:245*motionFactor(),easing:travelEase,fill:'both'})
 fade.onfinish=fade.oncancel=()=>{old.remove();if(paperVeil===old)paperVeil=null}
}
function previewOnPaper(f,arrival=null){
 if(!sheetVisible()||id!==f.id||!refreshProof)return
 const picture=developedPhoto(f)||arrival||preparedPhoto(f)
 if(arrival)arrival._arrival=true
 if(printSource===id&&pageSource?._arrival&&!arrival&&!developedPhoto(f))return
 if(printSource===id&&picture===pageSource)return
 if(printSource===id&&pageSource&&!picture)return
 if(printSource!==id){
  paperVeil?.remove();paperVeil=null
  loadNote(id);reelSource=null;printSource=id
  $('customTitle').value=''
 }else if(picture&&pageSource)fadePaper()
 pageSource=picture||null
 if(!picture){
  updateProofArrows()
  const c=$('pageCanvas')
  c.dataset.frame='';c.getContext('2d').clearRect(0,0,c.width,c.height)
  prepareFrame(f)
  if(flight?.out&&flight.key===id&&!flight.departing){
   const old=flight.out;flight.departing=true
   old.animate([{opacity:1},{opacity:0}],{duration:215*motionFactor(),easing:routeCurve,fill:'forwards'})
  }
  return
 }
 layoutPage()
}
let paperInputFrame=0,paperMoving=false,paperRest=0
function queuePaperInput(ev){
 if(ev.target.type==='range')paperMoving=true
 clearTimeout(paperRest)
 if(!paperInputFrame)paperInputFrame=requestAnimationFrame(()=>{
  paperInputFrame=0;layoutPage(paperMoving&&!contactMode)
 })
 if(paperMoving)paperRest=setTimeout(finishPaperInput,125)
}
function finishPaperInput(){
 clearTimeout(paperRest);cancelAnimationFrame(paperInputFrame)
 paperInputFrame=0;paperMoving=false
 if(sheetVisible())layoutPage()
}
function layoutPage(interactive=false){
 interactive=interactive===true
 if(!pageSource||!id||printSource!==id)return
 if(!interactive){rememberSheet();syncFinish()}
 const [w,h]=active()?.w?outputSize():[pageSource.width,pageSource.height],paper=+$('paper').value,dpi=+$('resolution').value,cover=$('coverageMode').value==='fill'
 const win=barePrint?null:catalog[paper].window
 const sheet=deckSheet(active(),aspect(pageSource))
 const landscape=sheet.W>sheet.H
 $('edge').max=Math.min(30,Math.min(...papers[paper])/2-5)
 $('direction').parentNode.hidden=$('edge').parentNode.hidden=!!win
 $('fitOptions').hidden=contactMode
 $('fitOptions').children[0].classList.toggle('on',!cover)
 $('fitOptions').children[1].classList.toggle('on',cover)
 if(!interactive&&!barePrint)syncReel(paper)
 const {W,H,iw,ih,left,top,cw,ch,x,y}=sheet,{zoom}=positionFor(),m=win?0:+$('edge').value
 const ppi=Math.round(25.4*Math.min(w/cw,h/ch))
 viewport={iw,ih,cw,ch,left,top,W,H,zoom};if(!interactive)placePaper();frameControls(win)
 let c=$('pageCanvas'),s=(refreshProof?Math.min(pageLimit(),1600):pageLimit())/Math.max(W,H)
 c.dataset.frame=id
 if(c.width!==Math.round(W*s))c.width=Math.round(W*s)
 if(c.height!==Math.round(H*s))c.height=Math.round(H*s)
 let ctx=c.getContext('2d',{colorSpace:'srgb'});ctx.resetTransform();ctx.imageSmoothingQuality=interactive||paperMoving?'medium':'high';ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
 ctx.scale(s,s);ctx.save();ctx.beginPath();ctx.rect(left,top,iw,ih);ctx.clip()
 if(!contactMode)ctx.drawImage(pageSource,left+(iw-cw)*(cw>iw?x/100:.5),top+(ih-ch)*(ch>ih?y/100:.5),cw,ch)
 ctx.restore()
 if(!contactMode)dressPrint(ctx,d.printFX,visibleImageRect(sheet),true)
 else{finishTarget=null;finishSerial++;clearTimeout(finishTimer)}
 if(win&&!contactMode)drawInk(ctx,paper,W,H,top,ih)
 txt('marginMM',m+' mm');txt('paperSize',W+' × '+H+' mm  ·  '+Math.round(W*dpi/25.4)+' × '+Math.round(H*dpi/25.4)+' px')
 txt('ppi',ppi+' PPI'+(ppi<dpi?' · 输出需插值':' · 分辨率充足')+(cw>iw+.01||ch>ih+.01?' · 裁去约 '+Math.round(100*(1-Math.min(iw,cw)*Math.min(ih,ch)/(cw*ch)))+'%':' · 保留整幅'))
 if(barePrint)txt('paperSize',w+' × '+h+' px')
 $('ppi').classList.toggle('gold',ppi<dpi)
 txt('pagePath',dest);txt('labFilm',currentFilmName().join('  /  ')+(d.model>=0&&!whole?' · 未缓存 AI 将在输出时运行':''))
 layoutKey={paper,dpi,margin:m,landscape,cover,x,y,zoom}
 if(contactMode){drawContact(c,ctx,W,H,m);updateProofArrows()}
 if(!interactive){syncWings();resumeTravel();positionDelivery();if(room==='output')syncOutputThumb()}
}
function makePage(confirmed=false){
 if(busy)return
 if(contactMode)return sendSheets()
 const entries=batch().map(f=>({id:f.id,d:copy(f.d),layout:frameFor(f)}))
 if(!confirmed&&entries.some(f=>f.d.model>=0&&f.d.mix!==0&&(f.id!==id||!whole)))
  return confirmEdit('冲印前运行整图 AI','处理可能需要几分钟。打印前会另行确认。','开始制作',()=>makePage(true))
 if(busy)return
 job='export';busy=true;count=failed=0;completed=[];$('reopen').hidden=true
 beginReceipt(entries.length);$('submit').disabled=true
 send({op:'export',format:'print',exif:$('keepExif').checked,gps:$('keepGPS').checked,layout:layoutKey,naming:$('naming').value,customTitle:$('customNameRow').hidden?'':$('customTitle').value,capture:$('capture').checked,batch:entries})
}
function sheetRows(){return room==='output'&&printMode?batch():checked.size?sequence.filter(f=>checked.has(f.id)):sequence}
function setSheet(on){
 if(on)barePrint=false
 if(contactMode!==on){
  rememberSheet();turnStock(on?1:-1);contactMode=on;sheetIndex=0;restoreSheet()
 }
 syncMode()
 layoutPage()
}
function sheetStep(delta){turnStock(delta);sheetIndex+=delta;layoutPage()}
const contactPaint=new Map()
let proofSerial=0
function drawContact(canvas,ctx,W,H,m){
 const serial=++proofSerial,items=sheetRows(),n=+$('perPage').value,pages=Math.ceil(items.length/n)
 sheetIndex=Math.min(pages-1,Math.max(0,sheetIndex))
 const rows=items.slice(sheetIndex*n,(sheetIndex+1)*n)
 contactPaint.clear();warmSurfaces()
 layoutKey.perPage=n
 txt('sheetRange',(sheetIndex+1)+' / '+pages+' 页')
 txt('labFilm',(items.length===sequence.length?'全部':'已选')+' · '+items.length+' 帧　/　接触印样')
 txt('ppi','输出含当前调整和已缓存 AI，不启动新的 AI 推理。')
 $('ppi').classList.remove('gold')
 const u=Math.min(W,H),s=canvas.width/W,gap=.012*u,offset=Math.max(gap,m)
 const [cols,lines]=(n===6?[2,3]:[3,4])[W>H?'reverse':'slice']()
 const cw=(W-2*offset+gap)/cols-gap,ch=(H-2*offset-.05*u+gap)/lines-gap
 canvas.width=canvas.width;ctx.scale(s,s);ctx.fillStyle='white';ctx.fillRect(0,0,W,H)
 ctx.fillStyle='#252525';ctx.font=(.016*u)+'px Consolas';ctx.textBaseline='top'
 ctx.fillText('Luma     /     '+String(sheetIndex+1).padStart(2,'0'),offset,offset)
 rows.forEach((f,i)=>{
  const x=offset+(i%cols)*(cw+gap),y=offset+.05*u+Math.floor(i/cols)*(ch+gap),h=ch-.032*u
  ctx.fillText(String(sequence.indexOf(f)+1).padStart(3,'0')+'   '+'*'.repeat(f.d.rating||0),x,y+h+gap/4)
  const paint=im=>{
   if(serial!==proofSerial||!contactMode||!sheetVisible()||!usable(im))return
   const w=im.naturalWidth||im.width,ph=im.naturalHeight||im.height
   const k=Math.min(cw/w,h/ph)
   ctx.save();ctx.fillStyle='white';ctx.fillRect(x,y,cw,h)
   ctx.drawImage(im,x+(cw-w*k)/2,y+(h-ph*k)/2,w*k,ph*k);dressPrint(ctx,f.d.printFX,[x+(cw-w*k)/2,y+(h-ph*k)/2,w*k,ph*k]);ctx.restore()
  }
  contactPaint.set(f.id,paint)
  const source=developedPhoto(f)||preparedPhoto(f)
  if(source)paint(source)
  else{
   const placeholder=new Image()
   placeholder.onload=()=>paint(developedPhoto(f)||preparedPhoto(f)||placeholder)
   placeholder.src='/'+(f._proof||f.id+'-hd.jpg')
  }
 })
}
function sendSheets(){
 const entries=sheetRows().map(f=>({id:f.id,d:copy(f.d),frame:sequence.indexOf(f)+1}))
 if(!entries.length)return
 job='export';busy=true;count=failed=0;completed=[];$('reopen').hidden=true
 beginReceipt(Math.ceil(entries.length/layoutKey.perPage));$('submit').disabled=true
 send({op:'export',format:'contacts',layout:layoutKey,batch:entries})
}
