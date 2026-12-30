let lockPending=''
const protectedPhoto=()=>!!active()?.locked||!!(id&&lockPending===id)
function refuseEdit(){
 if(!protectedPhoto())return false
 toast('照片已锁定，请先解锁');return true
}
function syncLock(){
 const on=!!active()?.locked,pending=!!(id&&lockPending===id)
 document.body.classList.toggle('editingLocked',on||pending)
 $('photoLock').hidden=!on&&!pending;$('photoLock').disabled=pending
 $('inspector').inert=$('subTools').inert=on||pending
 $('hist').inert=on||pending
 document.querySelectorAll('.bottom button').forEach((b,i)=>b.disabled=(on||pending)&&i!==1)
 for(const key of ['undo','redo','stepBack','revert'])if(on||pending)$(key).disabled=true
 if(on||pending)txt('stepInfo',pending?'正在保存…':'照片已锁定')
}
function toggleProtection(){
 const item=active()
 if(!item||isBack||busy||lockPending||pendingSave||styleSaving)return
 if(styleDraft)return leaveStyle(toggleProtection)
 const enable=!item.locked
 const apply=()=>{
  if(id!==item.id||pendingSave||busy)return
  lockPending=item.id;syncLock()
  send({op:'photoLock',id:item.id,locked:enable,look:item.d.rollLook||null})
 }
 if(enable&&changed(item))return confirmEdit('锁定照片','先保存当前调整，再锁定这张照片。','应用并锁定',()=>applySet([item],apply))
 apply()
}
function lockReceived(v){
 if(!v.photoLock)return false
 if(v.photoLock===lockPending)lockPending=''
 const item=recordsById.get(v.photoLock)
 if(item&&!v.lockError){
  item.locked=v.locked
  for(const node of Object.values(sampleNodes.get(item.id)||{}))node.classList.toggle('guarded',item.locked)
 }
 if(v.photoLock===id){
  if(v.locked){refine=pickingColor=false;overlay=-1;if(aiMode)fullView()}
  actions();stageChange();syncLock();draw()
 }
 toast(v.lockError?'无法保存锁定状态':v.locked?'照片已锁定':'已解锁')
 return true
}
function closePhotoMenu(restore=false){
 const menu=$('photoMenu')
 if(menu.hidden)return
 menu.hidden=true
 if(restore)canvas.focus({preventScroll:true})
}
function contextEdit(fn){
 if(styleDraft)return leaveStyle(()=>contextEdit(fn))
 if(refuseEdit())return
 if(aiMode||overlay!==-1){overlay=-1;aiMode=false;split=false;resetView=true}
 fn()
}
function showPhotoMenu(x,y){
 if(!id||room!=='edit'||document.querySelector('dialog:modal'))return
 const menu=$('photoMenu'),locked=protectedPhoto(),blocked=locked||busy||!!styleSaving
 menu.replaceChildren()
 const entry=(icon,label,fn,disabled=false,hint='')=>{
  const b=el('button',ic(icon)+'<span>'+label+'</span>'+(hint?'<small>'+hint+'</small>':''))
  b.disabled=disabled;b.setAttribute('role','menuitem')
  b.onclick=()=>{closePhotoMenu(true);fn()}
  menu.append(b)
 }
 const sep=()=>menu.append(document.createElement('hr'))
 if(!isBack)entry(locked?'lock-open':'lock',locked?'解锁照片':'锁定照片',toggleProtection,!!(busy||pendingSave||styleSaving||lockPending))
 if(loadedAlbum())entry('image','设为胶卷封面',setAlbumCover)
 sep()
 entry('rotate-ccw','向左旋转',()=>contextEdit(()=>rotate(-1)),blocked)
 entry('rotate-cw','向右旋转',()=>contextEdit(()=>rotate(1)),blocked)
 entry('flip-horizontal','水平翻转',()=>contextEdit(()=>update('水平翻转',{flip:!d.flip})),blocked)
 entry('crop','裁切与构图',()=>tab(3),blocked)
 sep()
 entry('maximize','适合窗口',fit)
 entry('zoom-in','实际像素',()=>scaleBy(1/actualZoom()),false,'100%')
 entry('columns-2',split?'结束对比':'对比原图',toggle)
 sep()
 entry('undo-2','撤回上一步',()=>historyMove(false),blocked||!active().undo.length&&!styleDraft&&!styleLast,'Ctrl+Z')
 entry('redo-2','重做',()=>historyMove(true),blocked||!active().redo.length,'Ctrl+Y')
 entry('copy','复制调整',copyEdits,false,'Ctrl+C')
 entry('clipboard-paste','粘贴调整',()=>contextEdit(pasteEdits),blocked||!clip,'Ctrl+V')
 entry('rotate-ccw','重置全部调整',()=>confirmEdit('重置全部调整','将清除这张照片的调整、蒙版和 AI 设置。','重置',()=>contextEdit(resetAll)),blocked)
 menu.hidden=false;menu.scrollTop=0
 const {width,height}=menu.getBoundingClientRect()
 menu.style.left=cap(x,8,innerWidth-width-8)+'px';menu.style.top=cap(y,8,innerHeight-height-8)+'px'
 if(!reduced())menu.animate([{opacity:0,translate:'0 6px'},{opacity:1,translate:'none'}],{duration:138,easing:travelEase})
 menu.querySelector('button:enabled')?.focus({preventScroll:true})
}
function initPhotoMenu(){
 const menu=$('photoMenu')
 canvas.tabIndex=-1
 canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(!painting&&!shapeDrag)showPhotoMenu(e.clientX,e.clientY)})
 window.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))closePhotoMenu()},true)
 window.addEventListener('blur',()=>closePhotoMenu())
 window.addEventListener('resize',()=>closePhotoMenu())
 window.addEventListener('wheel',e=>{if(!menu.contains(e.target))closePhotoMenu()},{capture:true,passive:true})
 window.addEventListener('keydown',e=>{
  if(menu.hidden){
   if(rowContext(e)){
    e.preventDefault();e.stopImmediatePropagation()
    const r=getBox(canvas);showPhotoMenu(centerX(r),centerY(r))
   }
   return
  }
  e.stopImmediatePropagation()
  if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();closePhotoMenu(true);return}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
  const list=[...menu.querySelectorAll('button:enabled')],i=list.indexOf(document.activeElement)
  e.preventDefault();list[e.key==='Home'?0:e.key==='End'?list.length-1:(i+(e.key==='ArrowDown'?1:-1)+list.length)%list.length]?.focus()
 },true)
 function rowContext(e){
  return room==='edit'&&!e.target.matches('input,textarea,select')&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')
 }
}
