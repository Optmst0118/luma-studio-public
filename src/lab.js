const stockPairs=[
 ['原色','无胶片模拟'],['Fujifilm Pro 400H','Crystal Archive II'],['Kodak Ektar 100','Ultra Endura'],
 ['Kodak Gold 200','Supra Endura'],['Kodak Portra 400','Portra Endura'],['Kodak Vision3 250D','2383'],['Kodak Vision3 500T','2383']
]
const labKeys=['film','amount','negativeEV','paperEV','paperContrast','paperWarm']
function filmCard(){
 const index=d.film||0
 return '<div class="row sectionTitle"><b>胶片冲印</b><small title="Andrea Volpato · CC BY-SA 4.0">spektrafilm</small></div>'+
 '<select id=stock class=wide aria-label="胶片型号" onchange="pickStock(+this.value)">'+[0,4,2,3,1,5,6].filter(i=>!i||films[i-1]).map(i=>'<option value="'+i+'" '+(i===index?'selected':'')+'>'+stockPairs[i][0]+'</option>').join('')+'</select>'+
 (index?'<div class=paperTag>配套相纸 / 印片　<b>'+stockPairs[index][1]+'</b></div>'+
 slider(['amount','混合强度',0,100,1,45])+slider(['negativeEV','底片 EV',-2,2,.05])+slider(['paperEV','放印 EV',-1.5,1.5,.05])+slider(['paperContrast','相纸反差'])+slider(['paperWarm','相纸暖调'])+
 '<div class=hint>底片曝光在模拟前生效。增加放印曝光使成片变暗。</div>':'')+
 '<button class="sub wide printLink" onclick="openLab()">'+ic('printer')+'相纸排版与打印</button>'
}
function pickStock(i){
 if(!i)return resetBlock('胶片冲印',labKeys)
 update(stockPairs[i][0],{film:i,amount:d.amount??45})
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
 if(panel===1){
  restoreButton(rows[0],'相机风格',()=>{if(d.preset!=null)update('复位 · 相机风格',clearLook(),true)})
  button(rows[1],'胶片冲印',labKeys)
  button(rows[2],'参考色彩',['ref','match','stats'])
 }
 if(panel===2)restoreButton(rows[0],'AI 修复和选区',()=>{
  aiMode=pickRegion=whole=false;patchKey='';resetView=true
  resetBlock('AI 修复','model mix up draft genSize steps seed prompt patch px py'.split(' '),{model:-1})
 })
 if(panel===3){
  restoreButton(rows[0],'旋转与翻转',()=>{resetView=true;resetBlock('旋转与翻转',['rotation','flip'])})
  restoreButton(rows[1],'裁切和位置',()=>{resetView=true;resetBlock('裁切和位置',['ratio','crop','cx','cy'])})
 }
 if(panel===5)restoreButton(rows[0],'高动态范围',()=>{
  inspectExposure=0;overlay=-1
  resetBlock('HDR',['strength','compress','headroom','fill','synthetic','hdr'],active().peak>1?{hdr:true,compress:0,fill:0}:{})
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
 return {type:t,ev:t==='gain'?0:['gradient','light','sky'].includes(t)?-.32:.32,boost:t==='gain'?-.25:0,level:t==='color'?18:t==='radial'?22:50,soft:t==='radial'?20:45,strokes:[]}
}
function setupLabTools(){
 restoreButton($('histInfo').parentNode,'直方图五个区域',()=>resetBlock('直方图',bands.map(x=>x[0])))
 restoreButton($('labHeading'),'相纸排版',()=>{initPage();layoutPage()})
 restoreButton($('export').querySelector('.row'),'导出参数',()=>{
  if(isBack)return
  $('naming').value='smart';$('customTitle').value='';$('capture').checked=true;$('keepExif').checked=false;$('range').value='one';setGrade(0)
 })
}
const catalog=PAPER_CATALOG,papers=catalog.map(p=>p.size)
let pageSource,layoutKey,labPhoto
function initPage(){
 $('perPage').value='6';sheetIndex=0
 $('paper').value=contactMode?'4':'0';$('resolution').value='300';$('edge').value='3'
 $('direction').value='auto';$('coverageMode').value='fit';positions.delete(positionKey())
}
let contactMode=false,sheetIndex=0,wantSheet=false
function openLab(contact=false){
 if(contact)wantSheet=true
 if(!id)return toast('请先载入照片')
 if(!active()?.w){labPhoto=id;render();return}
 if(busy||pendingSave)return toast('请等待当前操作完成')
 if(isBack)return toast('请在主工作区冲印')
 if(aiMode||overlay!==-1||seq!==ticket||!sampleBuffer){
  aiMode=false;overlay=-1;inspectExposure=0;labPhoto=id;render();return
 }
 labPhoto=null
 const {bytes,W,H}=sampleBuffer
 pageSource=document.createElement('canvas')
 const s=Math.min(1,900/Math.max(W,H)),tw=pageSource.width=Math.round(W*s),th=pageSource.height=Math.round(H*s)
 const px=new ImageData(tw,th,{colorSpace:'display-p3'})
 for(let y=0;y<th;y++)for(let x=0;x<tw;x++){
  let from=4*(Math.floor(y/s)*W+Math.floor(x/s)),to=4*(y*tw+x)
  for(let c=0;c<3;c++)px.data[to+c]=bytes[from+c]/257
  px.data[to+3]=255
 }
 pageSource.getContext('2d',{colorSpace:'srgb'}).putImageData(px,0,0)
 reelSource=null;printSource=id;goRoom('print');$('paperDialog').show()
 if(wantSheet){wantSheet=false;setSheet(true)}else if(startBatch){startBatch=false;if(contactMode)setSheet(false);layoutPage()}else layoutPage()
}
function layoutPage(){
 const [w,h]=outputSize(),paper=+$('paper').value,dpi=+$('resolution').value,cover=$('coverageMode').value==='fill'
 const win=catalog[paper].window
 const landscape=!win&&($('direction').value==='auto'?w>h:$('direction').value==='wide')
 $('edge').max=Math.min(30,Math.min(...papers[paper])/2-5)
 $('direction').parentNode.hidden=$('edge').parentNode.hidden=!!win
 $('fitOptions').hidden=contactMode
 $('fitOptions').children[0].classList.toggle('on',!cover)
 $('fitOptions').children[1].classList.toggle('on',cover)
 syncReel(paper)
 const [W,H]=landscape?[...papers[paper]].reverse():papers[paper],m=win?0:+$('edge').value
 const {x,y,zoom}=positionFor()
 const iw=win?win[0]:W-2*m,ih=win?win[1]:H-2*m,left=(W-iw)/2,top=win?5:m,k=(cover?Math.max(iw/w,ih/h):Math.min(iw/w,ih/h))*zoom
 const cw=w*k,ch=h*k,ppi=Math.round(25.4/k)
 viewport={iw,ih,cw,ch,left,top,W,H,zoom};frameControls(win)
 let c=$('pageCanvas'),s=1000/Math.max(W,H);c.width=Math.round(W*s);c.height=Math.round(H*s)
 let ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
 ctx.scale(s,s);ctx.save();ctx.beginPath();ctx.rect(left,top,iw,ih);ctx.clip()
 ctx.drawImage(pageSource,left+(iw-cw)*(cw>iw?x/100:.5),top+(ih-ch)*(ch>ih?y/100:.5),cw,ch)
 ctx.restore()
 if(win&&!contactMode)drawInk(ctx,paper,W,H,top,ih)
 txt('marginMM',m+' mm');txt('paperSize',W+' × '+H+' mm  ·  '+Math.round(W*dpi/25.4)+' × '+Math.round(H*dpi/25.4)+' px')
 txt('ppi',ppi+' PPI'+(ppi<dpi?' · 输出需插值':' · 分辨率充足')+(cw>iw+.01||ch>ih+.01?' · 裁去约 '+Math.round(100*(1-Math.min(iw,cw)*Math.min(ih,ch)/(cw*ch)))+'%':' · 保留整幅'))
 $('ppi').classList.toggle('gold',ppi<dpi)
 txt('pagePath',dest);txt('labFilm',stockPairs[d.film||0].join('  /  ')+(d.model>=0&&!whole?' · 未缓存 AI 将在输出时运行':''))
 layoutKey={paper,dpi,margin:m,landscape,cover,x,y,zoom}
 if(contactMode)drawContact(c,ctx,W,H,m)
}
function makePage(confirmed=false){
 if(busy)return
 if(contactMode)return sendSheets()
 const entries=batch().map(f=>({id:f.id,d:copy(f.d),layout:frameFor(f)}))
 if(!confirmed&&entries.some(f=>f.d.model>=0&&f.d.mix!==0&&(f.id!==id||!whole)))
  return confirmEdit('冲印前运行整图 AI','整图推理可能耗时数分钟。完成后将生成冲印文件，打印需另行确认。','开始制作',()=>makePage(true))
 if(busy)return
 job='export';busy=true;count=failed=0;completed=[];$('reopen').hidden=true
 beginReceipt(entries.length);$('submit').disabled=true
 send({op:'export',format:'print',layout:layoutKey,naming:$('naming').value,customTitle:$('customNameRow').hidden?'':$('customTitle').value,capture:$('capture').checked,batch:entries})
}
function sheetRows(){return checked.size?files.filter(f=>checked.has(f.id)):files}
function setSheet(on){
 contactMode=on;sheetIndex=0
 $('singleMode').classList.toggle('on',!on);$('sheetMode').classList.toggle('on',on)
 $('sheetOptions').hidden=!on;reelSource=null
 $('labFilm').nextElementSibling.hidden=on
 $('paper').value=on?'4':'0'
 $('coverageMode').value='fit'
 layoutPage()
}
function sheetStep(delta){sheetIndex+=delta;layoutPage()}
let proofSerial=0
function drawContact(canvas,ctx,W,H,m){
 const serial=++proofSerial,items=sheetRows(),n=+$('perPage').value,pages=Math.ceil(items.length/n)
 sheetIndex=Math.min(pages-1,Math.max(0,sheetIndex))
 const rows=items.slice(sheetIndex*n,(sheetIndex+1)*n)
 layoutKey.perPage=n
 txt('sheetRange',(sheetIndex+1)+' / '+pages+' 页')
 txt('labFilm',(checked.size?'已选':'全部')+' · '+items.length+' 帧　/　原片缩略图排版预览')
 txt('ppi','输出含当前调整和已缓存 AI，不启动新的 AI 推理。')
 $('ppi').classList.remove('gold')
 const u=Math.min(W,H),s=1000/Math.max(W,H),gap=.012*u,offset=Math.max(gap,m)
 const [cols,lines]=(n===6?[2,3]:[3,4])[W>H?'reverse':'slice']()
 const cw=(W-2*offset+gap)/cols-gap,ch=(H-2*offset-.05*u+gap)/lines-gap
 canvas.width=canvas.width;ctx.scale(s,s);ctx.fillStyle='white';ctx.fillRect(0,0,W,H)
 ctx.fillStyle='#252525';ctx.font=(.016*u)+'px Consolas';ctx.textBaseline='top'
 ctx.fillText('LUMA    /    CONTACT SHEET      '+String(sheetIndex+1).padStart(2,'0'),offset,offset)
 rows.forEach((f,i)=>{
  const x=offset+(i%cols)*(cw+gap),y=offset+.05*u+Math.floor(i/cols)*(ch+gap),h=ch-.032*u
  ctx.fillText(String(files.indexOf(f)+1).padStart(3,'0')+'   '+'*'.repeat(f.d.rating||0),x,y+h+gap/4)
  const im=new Image()
  im.onload=()=>{
   if(serial!==proofSerial||!contactMode)return
   const k=Math.min(cw/im.width,h/im.height)
   ctx.drawImage(im,x+(cw-im.width*k)/2,y+(h-im.height*k)/2,im.width*k,im.height*k)
  }
  im.src='/'+f.id+'.jpg'
 })
}
function sendSheets(){
 const entries=sheetRows().map(f=>({id:f.id,d:copy(f.d),frame:files.indexOf(f)+1}))
 if(!entries.length)return
 job='export';busy=true;count=failed=0;completed=[];$('reopen').hidden=true
 beginReceipt(Math.ceil(entries.length/layoutKey.perPage));$('submit').disabled=true
 send({op:'export',format:'contacts',layout:layoutKey,batch:entries})
}
