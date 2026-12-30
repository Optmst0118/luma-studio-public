// Mouse selection lives on the contact sheet. No native file drop or move.
let cutGesture=null,cutFrame=0,spliceTimer=0
let dockingCut=null
const joinEase='cubic-bezier(.22,.72,.15,1)'
function animateCut(node,frames,ms,delay=0){
 if(!node||reduced())return
 return node.animate(frames,{duration:ms*motionFactor(),delay:delay*motionFactor(),easing:joinEase,fill:'backwards'})
}
function cutLabel(node,text){
 node.title=text;node.setAttribute('aria-label',text)
}
function updateCutActions(){
 const n=checked.size
 $('createFromSelection').hidden=isBack
 $('createFromSelection').disabled=!n&&!id||!!importState?.running
 txt('createCount',(n||+!!id)+' 张')
 cutLabel($('createFromSelection'),n?'将已选照片复制到新胶卷':'将当前照片复制到新胶卷')
 $('batchGo').disabled=!n;$('multiPrint').disabled=n<2;$('sheetGo').disabled=sequence.length<2
 cutLabel($('batchGo'),'导出已选 · '+n)
 cutLabel($('multiPrint'),'同款冲印 · '+n)
 cutLabel($('pickToggle'),checked.has(id)?'取消选择':'选入批次')
 $('pickToggle').setAttribute('aria-pressed',String(checked.has(id)))
 $('pickToggle').innerHTML=ic(checked.has(id)?'circle-check':'circle')
 $('cutCount').hidden=!n;txt('cutCount',n)
}
function cutCounter(){
 const count=gridRows.length,n=checked.size
 $('count').style.visibility=!n&&count===sequence.length?'hidden':'visible'
 txt('count',n?'✓ '+n+'  /  '+sequence.length:count+' / '+sequence.length)
 cutLabel($('count'),'已选 '+n+' 张')
}
function markCut(key,on){
 if(on)checked.add(key);else checked.delete(key)
 const group=sampleNodes.get(key)
 for(const node of [group?.grid,group?.strip])if(node)node.querySelector('input').checked=on
}
function startMarquee(g){
 const grid=$('grid'),first=grid.firstElementChild,css=getComputedStyle(grid)
 const box=getBox(grid),tile=getComputedStyle(first)
 const xgap=parseFloat(css.columnGap)||0,ygap=parseFloat(css.rowGap)||0
 const x=first.offsetLeft,y=first.offsetTop,w=parseFloat(tile.width),h=parseFloat(tile.height)
 g.cells=grid._windowed?filmMetrics(grid):{x,y,w,h,dx:w+xgap,dy:h+ygap,cols:Math.max(1,css.gridTemplateColumns.trim().split(/\s+/).length)}
 g.selected=new Set(checked);g.initial=g.ctrl||g.shift?new Set(checked):new Set()
 g.anchor=g.y0-box.top+grid.scrollTop
 g.box=el('div','<b></b>');g.box.className='filmMarquee';document.body.append(g.box)
 grid.classList.add('selecting')
}
function cutScroll(node,y,edge){
 const r=getBox(node)
 const dy=y<r.top+edge?-cap((r.top+edge-y)/edge):cap((y-r.bottom+edge)/edge)
 const top=node.scrollTop
 if(dy)node.scrollTop+=Math.sign(dy)*Math.ceil(19*dy*dy)
 return node.scrollTop!==top
}
function drawMarquee(g){
 const grid=$('grid'),box=getBox(grid),moving=cutScroll(grid,g.y,32)
 const mx=cap(g.x-box.left,0,grid.clientWidth),my=cap(g.y-box.top,0,grid.clientHeight)+grid.scrollTop
 const left=Math.min(g.x0-box.left,mx),right=Math.max(g.x0-box.left,mx)
 const top=Math.min(g.anchor,my),bottom=Math.max(g.anchor,my)
 const y0=cap(top-grid.scrollTop,0,grid.clientHeight),y1=cap(bottom-grid.scrollTop,0,grid.clientHeight)
 sizeLayer(g.box,{x:left+box.left,y:y0+box.top,width:right-left,height:y1-y0})
 const c=g.cells,cols=c.cols
 const x0=Math.max(0,Math.floor((left-c.x-c.w)/c.dx)+1),x1=Math.min(cols-1,Math.floor((right-c.x)/c.dx))
 const row0=Math.max(0,Math.floor((top-c.y-c.h)/c.dy)+1),row1=Math.floor((bottom-c.y)/c.dy)
 const key=[x0,x1,row0,row1].join(':')
 if(g.region!==key){
  g.region=key
  const next=new Set(g.initial)
  for(let row=row0;row<=row1;row++)for(let col=x0;col<=x1;col++){
   const k=gridRows[row*cols+col]?.id
   if(k){if(g.ctrl&&g.initial.has(k))next.delete(k);else next.add(k)}
  }
  for(const k of g.selected)if(!next.has(k))markCut(k,false)
  for(const k of next)if(!g.selected.has(k))markCut(k,true)
  g.selected=next;g.box.firstChild.textContent=next.size
  cutCounter()
 }
 return moving
}
function stripCell(f){
 const cell=el('i',ic('image')),src=f._proof||f.id+'-hd.jpg'
 if(f.thumb){
  const photo=new Image();photo.alt='';photo.draggable=false
  photo.src='/'+src;cell.append(photo)
 }
 return cell
}
function looseStrip(rows){
 const strip=el('div',''),film=el('div','')
 strip.className='looseStrip';film.className='cutFilm'
 strip.setAttribute('aria-hidden','true')
 const limit=Math.max(138,Math.floor(innerWidth*.29)),n=Math.min(rows.length,limit)
 film.style.width=Math.min(n*64+9,limit)+'px'
 if(n>12)film.style.gap='0'
 for(let i=0;i<n;i++)film.append(stripCell(rows[Math.round(i*(rows.length-1)/Math.max(1,n-1))]))
 strip.append(film)
 if(rows.length>1){const badge=el('b',String(rows.length));strip.append(badge)}
 document.body.append(strip)
 return strip
}
function showReceivers(g){
 const rail=$('sourceRail'),tree=$('rollTree')
 g.folded=!tree.classList.contains('expanded');g.railTop=rail.scrollTop;g.compact=$('gridview').classList.contains('compact')
 rail.inert=false
 if(g.folded)foldRolls(true,false)
 document.body.classList.add('joiningFilm')
 animateCut(tree,[{opacity:.55,scale:'.96'},{opacity:1,scale:'1'}],213)
 if(tree.offsetTop<rail.scrollTop||tree.offsetTop+tree.offsetHeight>rail.scrollTop+rail.clientHeight)rail.scrollTop=Math.max(0,tree.offsetTop-22)
 g.folders=new Set(g.rows.map(frameFolder))
 for(const r of rollList){
  r.railButton?.classList.toggle('notReceiver',!!r.unavailable||g.folders.has(albumPath(r.path)))
 }
}
function hideReceivers(g){
 if(g.tailToken)send({op:'joinWindow',token:++laneSerial})
 document.body.classList.remove('joiningFilm');$('dropNew').classList.remove('receiving')
 if(g.folded)foldRolls(false,false)
 for(const b of $('railAlbums').children)b.classList.remove('notReceiver','receiving')
 syncRail()
 if(g.railTop!=null)$('sourceRail').scrollTop=g.railTop
}
function pickRows(){
 if(!checked.size)return [active()].filter(Boolean)
 // Keep selected frames that the current rating or text filter temporarily hides.
 const rows=gridRows.filter(f=>checked.has(f.id))
 if(rows.length!==checked.size){
  const shown=new Set(rows.map(f=>f.id))
  for(const f of files)if(checked.has(f.id)&&!shown.has(f.id))rows.push(f)
 }
 return rows
}
function freshRollName(){
 const base=String(currentFolder||'').split(/[\\/]/).filter(Boolean).pop()||''
 let stem=base.replace(/[\\/:*?"<>|\x00-\x1f]/g,'').trim().replace(/^[.$]+|[. ]+$/g,'').slice(0,98)
 if(!stem||stem.length<2||/^(nul|con|aux|prn|com\d|lpt\d)$/i.test(stem))stem=new Date().toLocaleDateString('sv-SE').replaceAll('-','.')
 const names=new Set(rollList.map(r=>r.name.toLowerCase()))
 let name=stem,n=1
 while(names.has(name.toLowerCase()))name=stem+' · '+ ++n
 return name
}
function createFromPick(){
 if(!id||overview||busy||isBack||importState?.running||cutGesture?.active)return
 const g={direct:true,tile:$('createFromSelection'),source:active()}
 if(!startCut(g))return
 const b=$('dropNew'),r=getBox(b),start=getBox(g.tile)
 g.strip.style.transform='translate3d('+(centerX(start)-g.width*.5)+'px,'+(centerY(start)-32)+'px,0)'
 g.x=centerX(r);g.y=centerY(r)
 aimCut(g,b);g.joinX=r.right+9;g.joinY=centerY(r)-27
 g.tail.style.transform='translate3d('+g.joinX+'px,'+g.joinY+'px,0)'
 landCut(g)
}
function startCut(g){
 if(dockingCut&&!importState?.running)releaseDock(dockingCut)
 const f=g.source||g.tile._record
 if(!f||busy||scanning||pendingSave||isBack||importState?.running||styleSaving){toast('请等待当前操作完成');return false}
 g.rows=g.direct||checked.has(f.id)?pickRows():[f]
 if(!g.rows.length)return false
 g.strip=looseStrip(g.rows)
 const origin=getBox(g.source?g.tile:g.tile.firstElementChild),width=g.strip.offsetWidth
 g.origin={x:centerX(origin)-width/2,y:centerY(origin)-36}
 g.width=width;spliceSurface(g)
 if(!g.direct)for(const item of g.rows)sampleNodes.get(item.id)?.grid?.classList.add('lifting')
 $('cutStatus').hidden=true;clearTimeout(spliceTimer)
 animateCut(g.strip.firstChild,[{opacity:.5,transform:'rotate(-3deg) scale(1.11)'},{opacity:1,transform:'rotate(0deg) scale(1)'}],240)
 showReceivers(g)
 return true
}
function paintRollEnd(g,key){
 const cell=g.tail?.querySelector('i')
 if(!cell)return
 const photo=new Image();photo.alt=''
 photo.onload=()=>{
  if(!cell.isConnected)return
  cell.replaceChildren(photo);animateCut(photo,[{opacity:.55},{opacity:1}],147)
 }
 photo.src='/'+key+'-hd.jpg'
}
function receiveRollEnd(v){
 if(v.generation!==albumGeneration)return
 const roll=rollList.find(r=>r.path===v.rollEnd)
 if(roll)roll.tailFrame=v.key
 const g=cutGesture||dockingCut
 if(g?.button?.dataset.path===v.rollEnd)paintRollEnd(g,v.key)
}
function aimCut(g,b){
 if(b===g.button)return
 if(g.tailToken){send({op:'joinWindow',token:++laneSerial});g.tailToken=null}
 clearTimeout(g.tailWait)
 g.snapFrom=g.strip.style.transform&&getComputedStyle(g.strip).transform
 g.snap?.cancel()
 g.button?.classList.remove('receiving')
 g.tail?.remove();g.tail=null;g.button=b
 g.strip.classList.toggle('ready',!!b)
 if(!b)return
 b.classList.add('receiving')
 const tail=g.tail=el('div','<div class="cutFilm"></div><span>'+ic('plus')+'</span>')
 tail.className='joinTail';tail.setAttribute('aria-hidden','true')
 document.body.append(tail)
 if(g.web){tail.classList.add('weaving');g.dockedAt=performance.now();tail.addEventListener('load',()=>loomFrame(g),true)}
 joiningFilm(g,rollList.find(r=>r.path===b.dataset.path))
 animateCut(tail,[{opacity:.35,clipPath:'inset(-10px 95% -10px -36px)'},{opacity:1,clipPath:'inset(-10px 0% -10px -36px)'}],245)
}
function moveCut(g){
 const list=$('railAlbums'),r=getBox(list),inside=g.x>=r.left-7&&g.x<=r.right+12&&g.y>=r.top-3&&g.y<=r.bottom+3
 const moving=inside&&list.scrollHeight>list.clientHeight&&cutScroll(list,g.y,19)
 let hit=document.elementFromPoint(g.x,g.y)?.closest('#railAlbums button,#dropNew')
 if(hit?.classList.contains('notReceiver'))hit=null
 aimCut(g,hit)
 let x=cap(g.x+19,6,innerWidth-g.width-7),y=cap(g.y-45,8,innerHeight-83)
 if(hit){
  const rect=getBox(hit)
  g.joinX=rect.right+9;g.joinY=centerY(rect)-27
  g.tail.style.transform='translate3d('+g.joinX+'px,'+g.joinY+'px,0)'
  x=g.joinX+g.joinWidth+14;y=g.joinY-4
 }
 const turn=hit?0:cap((g.x-(g.lastX??g.x))*.17,-6,6)
 g.lastX=g.x;g.ex=x;g.ey=y;loomFrame(g)
 g.strip.style.transform='translate3d('+x+'px,'+y+'px,0)'
 if(g.snapFrom){
  if(hit)g.snap=animateCut(g.strip,[{transform:g.snapFrom},{transform:g.strip.style.transform}],185)
  g.snapFrom=''
 }
 if(!g.gathered){
  g.gathered=true
  // Individual negatives converge into one perforated strip at pickup.
  if(!reduced())for(const [i,cell] of [...g.strip.firstChild.children].entries()){
   const source=getBox(sampleNodes.get(g.rows[i].id)?.grid?.firstElementChild)
   if(!source?.width||source.bottom<0||source.top>innerHeight)continue
   const dx=centerX(source)-x-(i+.5)*g.width/g.strip.firstChild.children.length,dy=centerY(source)-y-32
   animateCut(cell,[{opacity:.55,transform:'translate3d('+dx+'px,'+dy+'px,0) scale(1.48)'},{opacity:1,transform:'none'}],284,Math.min(126,i*12))
  }
 }
 g.strip.firstChild.style.transform='perspective(720px) rotateY('+(hit?0:-6)+'deg) rotateZ('+turn+'deg) scale('+(hit?.86:1)+')'
 return moving
}
function drawCut(){
 cutFrame=0
 const g=cutGesture
 if(!g?.active)return
 const scroll=g.tile?moveCut(g):drawMarquee(g)
 if(scroll)cutFrame=requestAnimationFrame(drawCut)
}
function returnCut(g){
 releaseLoom(g)
 const piece=g.strip
 clearTimeout(g.tailWait);g.tail?.remove()
 const ret=animateCut(piece,[{transform:piece.style.transform,opacity:1},{transform:'translate3d('+g.origin.x+'px,'+g.origin.y+'px,0) scale(.75)',opacity:0}],245)
 if(ret)ret.onfinish=ret.oncancel=()=>piece.remove()
 else piece.remove()
}
function spoolCut(g,ok){
 if(g.web&&ok){
  g.drawIn=performance.now();windCassette(g.tail)
  g.done=()=>{g.strip.remove();g.tail.remove();windCassette(g.button);releaseDock(g)}
  loomFrame(g);return
 }
 releaseLoom(g)
 if(g.tail&&ok){
  const n=g.tail,a=animateCut(n,[{clipPath:'inset(-10px -8px -10px -34px)'},{clipPath:'inset(-10px 100% -10px -34px)'}],380)
  if(a)a.onfinish=a.oncancel=()=>n.remove();else n.remove()
 }else g.tail?.remove()
 if(!ok){returnCut(g);return}
 const thumb=g.button?.firstElementChild,box=getBox(thumb)
 const goal=box?.width&&!g.compact&&!g.folded&&room==='roll'&&box.bottom>0&&box.top<innerHeight?box:g.end
 const start=g.strip.style.transform
 const tx=centerX(goal)-g.width*.5,ty=centerY(goal)-36
 const anim=animateCut(g.strip,[{transform:start,opacity:1,clipPath:'inset(0 0 0 0)'},{transform:'translate3d('+tx+'px,'+ty+'px,0) scale(.22)',opacity:.15,clipPath:'inset(0 22% 0 22%)'}],405)
 const done=()=>{g.strip.remove();windCassette(thumb);animateCut(thumb,[{scale:'.92'},{scale:'1.09',offset:.42},{scale:'1'}],340)}
 if(anim)anim.onfinish=anim.oncancel=done
 else done()
}
function landCut(g){
 const create=g.button===$('dropNew')
 const roll=create?{name:freshRollName()}:rollList.find(r=>r.path===g.button.dataset.path)
 if(!roll||busy||scanning||pendingSave||importState?.running||roll.unavailable||!create&&g.folders.has(albumPath(roll.path))){
  hideReceivers(g);returnCut(g);return
 }
 g.end=getBox(g.button.firstElementChild)
 const seam=g.joinX+g.joinWidth-1,from=getComputedStyle(g.strip).transform
 g.snap?.cancel()
 g.strip.style.transform='translate3d('+seam+'px,'+(g.joinY-4)+'px,0)'
 windCassette(g.button);g.strip.classList.add('joined')
 g.tail.classList.add('joined')
 animateCut(g.strip,[{transform:from},{transform:g.strip.style.transform}],223)
 animateCut(g.tail.querySelector('span'),[{opacity:0,scale:1.55},{opacity:1,scale:1}],160,139)
 g.start=performance.now();dockingCut=g;loomFrame(g)
 document.body.classList.add('cutPending')
 // Keep the grid free while large transfers run. The card owns the progress.
 g.park=setTimeout(()=>{
  if(!g.strip.isConnected||dockingCut!==g)return
  const card=getBox($('cutStatus'))
  g.parked=true
  if(g.web){spoolCut(g,true);return}
  const t='translate3d('+(card.x+27-g.width/2)+'px,'+(centerY(card)-32)+'px,0) scale(.12)'
  animateCut(g.tail,[{opacity:1},{opacity:0}],160)
  const a=animateCut(g.strip,[{transform:g.strip.style.transform,opacity:1},{transform:t,opacity:0}],360)
  const park=()=>{g.strip.remove();g.tail.remove()}
  if(a)a.onfinish=a.oncancel=park;else park()
  releaseDock(g)
 },Math.max(680,940*motionFactor()))
 const rows=originalsFor(g.rows),edits={};g.transferCount=rows.length
 for(const f of rows)if(changed(f))edits[f.id]=copy(f.d)
 savePreferences();clearTimeout(spliceTimer)
 importState={splice:g,rows,name:roll.name,move:false,running:true}
 job='import';busy=true;$('createFromSelection').disabled=true
 const card=$('cutStatus');card.hidden=false;card.classList.remove('cutIssue');$('cutSteps').title=''
 txt('cutRoll',roll.name);txt('cutSteps','0 / '+rows.length);card.title=roll.path
 $('cutProgress').max=rows.length;$('cutProgress').value=0
 $('cutOpen').hidden=true;$('cutStop').disabled=false;$('cutStop').innerHTML=ic('x')
 cutLabel($('cutStop'),'取消导入')
 animateCut(card,[{opacity:0,translate:'-50% 12px'},{opacity:1,translate:'-50% 0'}],220)
 send({op:'rollTransfer',ids:rows.map(f=>f.id),name:roll.name,create,move:false,picked:false,splice:true,edits})
}
function releaseDock(g){
 if(dockingCut!==g)return
 if(g.web){releaseLoom(g);g.strip.remove();g.tail?.remove()}
 clearTimeout(g.park);document.body.classList.remove('cutPending')
 hideReceivers(g);dockingCut=null
}
function cutProgress(v){
 const done=v.rollProgress
 $('cutProgress').value=done
 txt('cutSteps',done+' / '+v.total)
 $('cutSteps').title=v.filename
}
function finishCut(g,v){
 const n=v.links.length,ok=n>0,problem=v.issues?.length||v.cancelled
 const target=rollList.find(r=>r.path===g.button.dataset.path)
 if(target&&ok){target.tailFrame=null;target.count=(target.count||0)+n;updateRailAlbum(target)}
 clearTimeout(g.park)
 const step=()=>{
  if(g.parked){
   if(ok)animateCut(target?.railButton?.firstElementChild,[{scale:'.84'},{scale:'1.11',offset:.43},{scale:'1'}],355)
   return
  }
  spoolCut(g,ok);if(!g.web)releaseDock(g)
 }
 if(reduced())step()
 else setTimeout(step,Math.max(0,460*motionFactor()-(performance.now()-g.start)))
 if(!cutGesture)for(const [old] of v.links)if(checked.has(old))markCut(old,false)
 syncChecks(false)
 if(room==='roll'&&!overview)cutCounter()
 $('cutProgress').value=n
 $('cutSteps').title=(v.issues||[]).join('\n')
 $('cutStatus').classList.toggle('cutIssue',!!problem)
 txt('cutSteps',(v.cancelled?'已停止 · ':'')+n+' / '+g.transferCount)
 txt('cutRoll',problem&&v.issues?.length?v.issues[0]:importState.name)
 $('cutStatus').title=problem?$('cutSteps').title:v.folder
 $('cutStop').disabled=false;$('cutStop').innerHTML=ic('x')
 cutLabel($('cutStop'),'关闭')
 $('cutOpen').hidden=!ok
 $('cutOpen').onclick=()=>{
  if(busy||!v.folder)return
  $('cutStatus').hidden=true
  loadDirectory(v.folder,()=>{shelfPick=v.links[0][1]})
 }
 if(!problem)spliceTimer=setTimeout(()=>$('cutStatus').hidden=true,5800)
 importState=null;updateCutActions()
}
function endCut(e,cancel=false){
 const g=cutGesture
 if(!g||e.pointerId!=null&&g.pointer!==e.pointerId)return
 if(g.active&&e.type==='pointerup'){
  g.x=e.clientX;g.y=e.clientY
  if(g.tile)moveCut(g);else drawMarquee(g)
 }
 cancelAnimationFrame(cutFrame);cutFrame=0;cutGesture=null
 const grid=g.originNode||$('grid')
 if(grid.hasPointerCapture(g.pointer))grid.releasePointerCapture(g.pointer)
 if(!g.active){
  if(!cancel&&!g.tile&&!g.ctrl&&!g.shift&&e.target===grid){checked.clear();syncChecks()}
  return
 }
 const stop=evt=>{evt.stopImmediatePropagation();evt.preventDefault()}
 grid.addEventListener('click',stop,true)
 setTimeout(()=>grid.removeEventListener('click',stop,true),0)
 if(g.tile){
  for(const item of g.rows)sampleNodes.get(item.id)?.grid?.classList.remove('lifting')
  if(!cancel&&g.button){landCut(g);return}
  hideReceivers(g);returnCut(g)
 }else{
  if(cancel){checked.clear();g.saved.forEach(k=>checked.add(k))}
  g.box.remove();grid.classList.remove('selecting');syncChecks(true,!cancel)
 }
}
function initCuts(){
 const grid=$('grid')
 const viewer=document.querySelector('.lightTable')
 viewer.addEventListener('dragstart',e=>e.preventDefault())
 viewer.addEventListener('pointerdown',e=>{
  if(!id||e.button!==0||e.pointerType==='touch'||cutGesture||room!=='roll'||overview)return
  cutGesture={tile:viewer,source:active(),originNode:viewer,pointer:e.pointerId,x0:e.clientX,y0:e.clientY}
 })
 viewer.addEventListener('lostpointercapture',e=>endCut(e,true))
 grid.addEventListener('dragstart',e=>e.preventDefault())
 grid.addEventListener('pointerdown',e=>{
  if(overview||room!=='roll'||e.button!==0||e.pointerType==='touch'||!grid.children.length||cutGesture||e.target.closest('input')||e.clientX>=getBox(grid).left+grid.clientWidth)return
  let tile=e.target.closest('.tile')
  if(tile){
   const b=getBox(tile.firstElementChild)
   if(e.altKey||e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)tile=null
  }
  cutGesture={tile,pointer:e.pointerId,x0:e.clientX,y0:e.clientY,ctrl:e.ctrlKey||e.metaKey,shift:e.shiftKey}
 })
 window.addEventListener('pointermove',e=>{
  const g=cutGesture
  if(!g||e.pointerId!==g.pointer)return
  if(!(e.buttons&1)){endCut(e,true);return}
  g.x=e.clientX;g.y=e.clientY
  if(!g.active){
   if(Math.hypot(g.x-g.x0,g.y-g.y0)<5)return
   if(g.tile){if(!startCut(g)){cutGesture=null;return}}
   else{g.saved=new Set(checked);startMarquee(g)}
   ;(g.originNode||grid).setPointerCapture(g.pointer);g.active=true
  }
  if(!cutFrame)cutFrame=requestAnimationFrame(drawCut)
 },true)
 window.addEventListener('pointerup',e=>endCut(e),true)
 window.addEventListener('pointercancel',e=>endCut(e,true),true)
 grid.addEventListener('lostpointercapture',e=>endCut(e,true))
 window.addEventListener('blur',e=>endCut(e,true))
 window.addEventListener('resize',e=>endCut(e,true))
 window.addEventListener('keydown',e=>{
  if(!cutGesture?.active)return
  if(e.key==='Escape')endCut(e,true)
  e.preventDefault();e.stopImmediatePropagation()
 },true)
 $('cutStop').onclick=()=>{
  if(importState?.splice&&importState.running){$('cutStop').disabled=true;send({op:'cancel'})}
  else $('cutStatus').hidden=true
 }
}

