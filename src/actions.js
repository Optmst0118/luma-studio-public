// Context commands use the same keyboard navigation and states as the menu bar.
let recentControl=null
function showAction(dialog,anchor=true){
 const opened=document.querySelectorAll('dialog.actionSheet[open]')
 for(const other of opened)if(other!==dialog&&other.id!=='loadRoll'&&other.id!=='cloudReview')other.close()
 dialog.classList.add('actionSheet')
 dialog.style.removeProperty('left');dialog.style.removeProperty('top')
 dialog.style.removeProperty('bottom');dialog.style.removeProperty('translate')
 if(!dialog.open)dialog.show()
 const point=anchor&&recentControl&&performance.now()-recentControl.at<760?recentControl:null
 if(point&&dialog.offsetHeight<innerHeight*.65){
  const w=dialog.offsetWidth,h=dialog.offsetHeight
  const y=point.bottom+8+h<innerHeight-30?point.bottom+8:point.top-h-8
  Object.assign(dialog.style,{left:cap(point.x-w*.5,12,innerWidth-w-12)+'px',top:cap(y,40,innerHeight-21-h)+'px',bottom:'auto',translate:'none'})
 }
 if(!reduced())dialog.animate([{opacity:0,transform:'translateY(9px) scale(.978)'},{opacity:1,transform:'none'}],{duration:225*motionFactor(),easing:travelEase})
}
function commandMenu(e,list){
 const rows=list.filter((v,i)=>v||v===null&&i&&list.slice(0,i).some(Boolean)&&list.slice(i+1).some(Boolean))
 if(!rows.length)return
 e.preventDefault();e.stopImmediatePropagation();hideMenu();closePhotoMenu()
 const anchor=el('span','');anchor.innerText=menuLang('快捷操作','Actions')
 anchor.getBoundingClientRect=()=>({left:e.clientX,top:e.clientY,bottom:e.clientY,right:e.clientX,x:e.clientX,y:e.clientY,width:0,height:0})
 menuState.prior=e.target;menuState.index=menuTitles.length
 popCommands(anchor,rows,0,true)
}
function contextual(e){
 const el=e.target
 if(el.closest('canvas')?.oncontextmenu)return
 if(el.closest('.appPopup,#photoMenu,#appMenus')||painting||shapeDrag)return
 const cmd=(label,run,icon='',ok=true,checked=null)=>({label,run,ok:!!ok,icon,checked})
 const sub=(label,items)=>({label,items,ok:items.some(v=>v?.ok)})
 const options=s=>[...s.options].filter(o=>!o.disabled&&!o.hidden).map(o=>cmd(o.text,()=>{s.value=o.value;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}))},'',!s.disabled,s.value===o.value))
 const menu=items=>commandMenu(e,items)
 const b=el.closest('button'),input=el.closest('input,textarea,select')||el.closest('label')?.querySelector('input,select')
 const slider=el.closest('[data-s]')?.querySelector('input[type=range]')||(input?.type==='range'?input:null)
 const idle=!busy&&!scanning&&!pendingSave&&!styleSaving
 if(slider){
  const group=slider.closest('[data-s]'),change=v=>{
   slider.value=String(v)
   for(const action of ['input','change'])slider.dispatchEvent(new Event(action,{bubbles:true}))
  }
  const increment=Number(slider.step)||1
  const def=group?.dataset.def??({paperZoom:100,quality:95,edge:0,exposureScope:0})[slider.id]??slider.defaultValue
  return menu([cmd('恢复默认值',()=>change(def),'rotate-ccw',!slider.disabled&&def!==''),cmd('精调  +'+increment,()=>change(+slider.value+increment),'plus',!slider.disabled),cmd('精调  −'+increment,()=>change(+slider.value-increment),'',!slider.disabled),group&&cmd('输入数值',()=>{const n=group.querySelector('input[type=number]');n?.focus();n?.select()},'sliders-horizontal'),cmd('复制数值',()=>navigator.clipboard.writeText(slider.value).catch(()=>toast('无法复制')),'copy')])
 }
 if(input?.tagName==='SELECT')return menu(options(input))
 if(input?.type==='checkbox')return menu([cmd(input.checked?'关闭':'开启',()=>input.click(),'check',!input.disabled,input.checked)])
 if(input?.matches('input:not([type=password]),textarea'))return menu([
  cmd('全选',()=>{input.focus();input.select()}),
  cmd('复制',()=>{input.focus();document.execCommand('copy')},'copy'),
  cmd('粘贴',async()=>{try{const value=await navigator.clipboard.readText();input.focus();input.setRangeText(value,input.selectionStart,input.selectionEnd,'end');input.dispatchEvent(new Event('input',{bubbles:true}))}catch{toast('请用 Ctrl+V 粘贴')}},'clipboard-paste',!input.readOnly)])
 if(el.closest('.actionSheet')){
  const dialog=el.closest('.actionSheet')
  return menu([b&&cmd(b.title||b.innerText.trim()||'使用此设置',()=>b.click(),'check',!b.disabled),cmd('收起面板',()=>dismissAction(dialog),'arrow-left',dialog.id!=='loadRoll'||!importState?.running)])
 }
 if(el.closest('.coilScene')&&coil){
  const g=coil.mesh,r=g&&getBox(coil.well)
  const frame=(g&&g.hit(e.clientX-r.left,e.clientY-r.top))||el.closest('[data-n]')
  return menu([frame&&cmd('调整这张照片',()=>frame.click(),'sliders-horizontal',idle),
   cmd('收起胶卷',()=>closeCoil(),'arrow-left'),cmd('添加到本卷…',()=>chooseAlbumSource(false,coil.r.name),'images',idle&&!coil.r.temp),
   sub('切换视图',fileCommands(6)[2].items)])
 }
 const clipFrame=el.closest('.lane button[data-id]')
 if(clipFrame){
  const album=clipFrame.closest('.lane')._roll
  return menu([cmd('查看这张照片',()=>clipFrame.click(),'image',idle),cmd('展开到这一帧',()=>coilFocus(album,album.card,+clipFrame.dataset.frame),'film',idle),cmd('添加到本卷…',()=>chooseAlbumSource(false,album.name),'plus',idle&&!album.temp)])
 }
 const folder=el.closest('#devices button,#directories button')
 if(folder&&folder.title)return menu([cmd('浏览文件夹',()=>browse(folder.title),'folder-open',idle),cmd('打开照片',()=>loadDirectory(folder.title),'images',idle),cmd('复制路径',()=>navigator.clipboard.writeText(folder.title).catch(()=>toast('无法复制')),'copy')])
 const albumNode=el.closest('.albumUnit,#railAlbums button[data-path]')
 const roll=albumNode&&rollList.find(r=>r.path===albumNode.dataset.path)
 if(room==='roll'&&(overview||roll)&&(el.closest('#albumPage,#rollTree,#sourceRail,#gridview')||roll)){
  const sort=$('albumSort')
  return menu([roll&&cmd('展开胶卷',()=>coilFocus(roll,roll.card),'film',idle&&!roll.unavailable),
   roll&&cmd('查看全部照片',()=>loadAlbum(roll),'images',idle&&!roll.unavailable),
   roll&&cmd('添加到本卷…',()=>chooseAlbumSource(false,roll.name),'plus',idle&&!roll.temp),
   cmd('新建胶卷…',()=>chooseAlbumSource(true),'folder-plus',idle),
   cmd('打开文件夹…',()=>pick('folder'),'folder-open',idle),null,
   sub('排序',[...options(sort),null,cmd('反转顺序',()=>$('sortFlip').click(),'arrow-right-left')]),
   sub('胶卷架视图',fileCommands(6)[2].items),cmd('刷新胶卷',()=>send({op:'rolls'}),'rotate-cw',idle)])
 }
 const tile=el.closest('.tile,.fanCard')
 const f=tile?recordsById.get(tile.dataset.key):active()
 if(f&&(tile||el.closest('.proofArea,#rollCanvas,#rollPreview,.lightTable')||room==='output'&&el.closest('#stage'))){
  const current=f===active(),paper=sheetVisible()&&!contactMode
  const pickPhoto=()=>{if(!current)pageSelect(f)}
  const out=()=>{pickPhoto();if(id!==f.id)return;if(room!=='output')exportBox(paper);selectRange('one')}
  const check=()=>{if(checked.has(f.id))checked.delete(f.id);else checked.add(f.id);syncChecks();if(room==='output'){syncSelectedRange();summary()}}
  return menu([!current&&cmd('切换到这张',pickPhoto,'image',idle),
   cmd('进入调整',()=>{pickPhoto();if(id===f.id)library(false)},'sliders-horizontal',idle),
   cmd(checked.has(f.id)?'取消选中':'选中照片',check,'check',idle,checked.has(f.id)),null,
   paper&&current&&room==='print'&&cmd('构图复位',resetPosition,'rotate-ccw',idle&&room==='print'),
   paper&&current&&room==='print'&&sub('相纸填充',['fit','fill'].map((m,i)=>cmd(i?'铺满':'完整显示',()=>chooseFit(m),'',idle&&room==='print',$('coverageMode').value===m))),
   paper&&current&&room==='print'&&sub('切换相纸',[cmd('上一款',()=>nextPaper(-1),'chevron-left',room==='print'),cmd('下一款',()=>nextPaper(1),'chevron-right',room==='print')]),
   current&&room==='output'&&printMode&&!contactMode&&cmd('白底与相纸投影',()=>$('mountPaper').click(),'',idle,$('mountPaper').checked),
   room==='output'&&printMode&&cmd('返回冲印排版',backRoom,'arrow-left',idle),
   room!=='print'&&room!=='output'&&cmd('冲印这张',()=>{pickPhoto();if(id===f.id)openLab()},'printer',idle),
   cmd('准备导出这张',out,'image',idle&&!isBack),cmd('准备导出整卷',()=>{if(room!=='output')exportBox(paper);selectRange('roll')},'film',idle&&!isBack),
   current&&cmd('复制调整',copyEdits,'copy'),cmd('查看输出文件夹',()=>send({op:'reveal'}),'folder-open')])
 }
 if(el.closest('#export,#deliverySeal,#receipt'))return menu([sub('导出范围',options($('range'))),
  !printMode&&sub('输出规格',[...$('grades').children].map((btn,i)=>cmd(btn.innerText,()=>setGrade(i),'',idle,i===gradeIndex))),
  cmd('命名与拍摄信息',()=>$('saveOptions').open=!$('saveOptions').open,'list-checks',!$('saveOptions').hidden),
  cmd('更改保存位置',()=>pick('destination'),'folder-open',idle),
  cmd('打开输出文件夹',()=>send({op:'reveal'}),'folder-open'),delivery&&cmd('导出详情',()=>$('receipt').hidden=false,'list-checks')])
 if(el.closest('#grid,#strip,#collection,#contactInfo'))return menu([cmd('全选',checkAll,'check'),cmd('清除选择',()=>{checked.clear();syncChecks()}),sub('排序',options($('order'))),cmd('返回胶卷架',albumHome,'film',idle)])
 if(el.closest('#paperDialog'))return menu([cmd('上一款相纸',()=>nextPaper(-1),'chevron-left'),cmd('下一款相纸',()=>nextPaper(1),'chevron-right'),cmd('构图复位',resetPosition,'rotate-ccw',!contactMode),cmd('继续导出',()=>exportBox(true),'printer',idle)])
 const maskRow=el.closest('.maskrow')
 if(maskRow){
  const ix=[...document.querySelectorAll('#inspector .maskrow')].indexOf(maskRow),m=d.masks?.[ix]
  if(m)return menu([cmd('调整这层',()=>{maskIndex=ix;refine=pickingColor=false;showMask(-1)},'sliders-horizontal'),cmd('显示范围',()=>{maskIndex=ix;showMask(overlay===ix?-1:ix)},'eye',true,overlay===ix),cmd(m.disabled?'启用蒙版':'暂时隐藏',()=>modify(ix,'disabled'),'eye-off',!protectedPhoto()),cmd('反选',()=>modify(ix,'invert'),'flip-horizontal',!protectedPhoto(),!!m.invert),null,cmd('删除蒙版…',()=>removeLayer(ix),'trash-2',!protectedPhoto())])
 }
 const stepRow=el.closest('.processStep')
 if(stepRow){
  const k=stepRow.dataset.step,mark=stepRow.querySelector('[role=checkbox]'),head=document.querySelector('.processHead button')
  return menu([mark&&cmd('进入'+stepName(k),()=>enterStep(k),'chevron-right'),mark&&cmd(mark.getAttribute('aria-checked')==='true'?'标为未完成':'标为完成',()=>mark.click(),'check'),...(!mark?[...stepRow.querySelectorAll('button')].map(btn=>cmd(btn.title,()=>btn.click(),'',!btn.disabled)):[]),cmd(head.innerText,()=>head.click(),'list-checks')])
 }
 const stock=el.closest('.stockCard')
 if(stock)return menu([cmd('使用这款胶片',()=>stock.click(),'film',idle&&!stock.disabled,stock.classList.contains('on')),cmd('管理胶片',()=>openPreferences('film'),'settings'),cmd('导入 LUT…',()=>send({op:'pickCube'}),'plus',idle)])
 if(el.closest('#tabs,#subTools'))return menu([...basicSections.map(([k,label])=>cmd(label,()=>tab(k),'sliders-horizontal',idle,panel===k)),null,...categories.slice(1).map(([k,label,icon])=>cmd(label,()=>tab(k),icon,idle,panel===k))])
 if(el.closest('#inspector,#tabs,#subTools,.histbox,.bottom')){
  const reset=el.closest('details,.panel')?.querySelector('.cardReset')
  return menu([b&&cmd(b.title||b.innerText.trim().slice(0,22)||'使用此设置',()=>b.click(),'check',idle&&!b.disabled),reset&&cmd('恢复本组默认值',()=>reset.click(),'rotate-ccw',!protectedPhoto()),cmd('撤回',()=>historyMove(false),'undo-2',!!active()?.undo.length),cmd('重做',()=>historyMove(true),'redo-2',!!active()?.redo.length),null,cmd('复制调整',copyEdits,'copy',!!id),cmd('粘贴调整',pasteEdits,'clipboard-paste',!!clip&&!protectedPhoto()),cmd('查看流程',()=>tab(4),'list-checks',!!id)])
 }
 if(el.closest('#stage')&&room==='edit')return
 if(el.closest('header,#workflow,.tools,footer,#sourceRail')||b)return menu([cmd('选片',()=>library(true),'images',idle&&!isBack),cmd('调整',()=>library(false),'sliders-horizontal',idle&&!!id&&!overview),cmd('冲印',()=>openLab(),'printer',idle&&!!id&&!overview&&!isBack),cmd('导出',()=>exportBox(),'folder-output',idle&&!!id&&!overview&&!isBack),null,cmd('显示与性能',()=>openPreferences('preview'),'settings'),cmd('键盘快捷键',()=>showMenuHelp(false))])
}
function syncSelectedRange(){
 const range=$('range'),opt=range.querySelector('[value=checked]')
 if(checked.size){if(!opt)range.add(new Option('已选','checked'));range.querySelector('[value=checked]').textContent='已选 · '+checked.size}
 else if(opt){if(range.value==='checked')range.value='one';opt.remove()}
}
function dismissAction(dialog){
 if(dialog.id==='cloudReview'){dropCloud();return}
 if(dialog.id==='loadRoll'&&importState?.running)return
 dialog.close()
}
function initActions(){
 document.addEventListener('pointerover',e=>{
  if(!e.target.closest('.coilScene.spatial'))anticipateFrame(e.target.closest('.tile,.lane [data-id],.coilRow [data-key],.fanCard'),e.target.closest('.coilRow')?coil:null)
 },true)
 document.addEventListener('contextmenu',contextual,true)
 window.addEventListener('pointerdown',e=>{
  const origin=e.target.closest('button,label,[role=button]')
  const rect=origin&&getBox(origin);recentControl=rect?{top:rect.top,bottom:rect.bottom,x:centerX(rect),at:performance.now()}:null
  for(const a of document.querySelectorAll('.actionSheet[open]')){
   if(a.contains(e.target)||e.target.closest('.appPopup')||['loadRoll','cloudReview','textStudio'].includes(a.id))continue
   a.close()
  }
 },true)
 window.addEventListener('keydown',e=>{
  const a=e.target.closest('.actionSheet[open]')||document.querySelector('.actionSheet[open]')
  if(!a||menuState.index>=0)return
  if(e.key==='Escape'){
   e.preventDefault();e.stopImmediatePropagation()
   dismissAction(a)
  }else if(a.contains(e.target)&&!e.target.matches('input,textarea,select'))e.stopImmediatePropagation()
 },false)
}
