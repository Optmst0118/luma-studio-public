// Window-level menu. Build commands when opening so that drafts, read-only
// photos, selections, destinations and history use the current document.
const menuTitles=[
 ['F','文件','File'],['E','编辑','Edit'],['D','修改照片','Develop'],
 ['P','照片','Photo'],['S','设置','Settings'],['T','工具','Tools'],
 ['V','视图','View'],['W','窗口','Window'],['H','帮助','Help']
]
const menuState={index:-1,stack:[],prior:null,timer:0}
const menuLang=(zh,en)=>$('language').value==='en'?en:zh
let fullWindow=false
function fileCommands(index){
 const ready=!!id&&!overview&&!!active(),free=!busy&&!scanning&&!pendingSave&&!styleSaving&&!painting&&!padGesture&&!shapeDrag
 const has=ready&&free,normal=free&&!isBack,edit=has&&!protectedPhoto(),roll=room==='roll'&&ready
 const cmd=(z,en,run,ok=true,hint='',icon='',checked=null)=>({label:menuLang(z,en),run,ok:!!ok,hint,icon,checked})
 const sub=(z,en,items)=>({label:menuLang(z,en),items,ok:items.some(i=>i?.ok)})
 const work=fn=>()=>{
  const move=()=>{if(room!=='edit')library(false);fn()}
  if(styleDraft)leaveStyle(move);else move()
 }
 const tool=(z,en,n,key='',icon='')=>cmd(z,en,work(()=>tab(n)),edit,key,icon)
 const prefs=(z,en,k,icon='')=>cmd(z,en,()=>openPreferences(k),true,'',icon)
 const check=(z,en,k)=>cmd(z,en,()=>$(k).click(),free&&!$(k).disabled,'','',$(k).checked)
 const roomCmd=(z,en,k,fn,ok=true,hint='')=>cmd(z,en,fn,ok,hint,'',room===k)
 const texture=(z,en,k)=>cmd(z,en,work(()=>{tab(8);padChoose('texture',k)}),edit,'','',d?.palette?.texture===k)
 const selectTool=(z,en,kind)=>cmd(z,en,work(()=>{tab(6);addLayer(kind)}),edit)
 const shelf=(z,en,k)=>cmd(z,en,()=>{
  const go=()=>{
   if(coil)closeCoil(true)
   if(!overview)albumHome()
   setShelfMode(k)
  }
  if(styleDraft)leaveStyle(go);else go()
 },normal,'Ctrl+'+(['folders','rack','lanes','list'].indexOf(k)+1),'',overview&&!coil&&shelfMode===k)
 const primary=(z,en,n,go,ico)=>cmd(z,en,work(()=>{tab(n);go()}),edit,'',ico)
 const win=action=>()=>send({op:'windowCommand',action})
 const pair=ready&&(room==='edit'?editorPair():mateById.get(id))
 const marked=!!checked.size,locked=ready&&protectedPhoto()
 switch(index){
 case 0:return [
  cmd('打开照片…','Open photos…',()=>pick('files'),normal,'Ctrl+Shift+O','image'),
  cmd('打开文件夹…','Open folder…',()=>pick('folder'),normal,'','folder-open'),
  cmd('从存储卡导入…','Import from card…',()=>{if(coil)closeCoil(true);chooseAlbumSource(true);if($('albumSources').open)pickAlbumSource('card')},normal,'','memory-stick'),
  cmd('上次选片','Last selection',resumeLast,normal&&overview&&!$('lastSession').hidden),
  null,cmd('新建胶卷…','New roll…',()=>chooseAlbumSource(true),normal,'Ctrl+O','folder-plus'),
  cmd('添加到本卷…','Add to this roll…',()=>chooseAlbumSource(false,loadedAlbum().name),has&&normal&&!!loadedAlbum(),'','film'),
  cmd('所选照片装入胶卷…','Add selection to roll…',()=>showImport(),has&&normal&&roll),
  cmd('将所选照片装入新胶卷','New roll from selection',createFromPick,has&&roll&&normal&&marked),
  null,cmd(styleDraft?'应用到整卷':'应用调整',styleDraft?'Apply to roll':'Apply edits',()=>styleDraft?saveStyle():applySet(),has&&(styleDraft||edit&&changed(active())),'Ctrl+S','check'),
  cmd('冲印与打印…','Print…',()=>openLab(),has&&!isBack,'Ctrl+P','printer'),
  cmd('导出…','Export…',()=>exportBox(),has&&!isBack,'Ctrl+E','share'),
  cmd('选择导出文件夹…','Set export folder…',()=>pick('destination'),normal,'','folder-output'),
  null,cmd('退出 Luma','Quit Luma',requestExit,true,'Alt+F4')]
 case 1:return [
  cmd('撤回上一步','Undo',()=>historyMove(false),edit&&(active().undo.length||styleDraft||panel===1&&styleLast?.folder===frameFolder(active())),'Ctrl+Z','undo-2'),
  cmd('重做','Redo',()=>historyMove(true),edit&&active().redo.length,'Ctrl+Y','redo-2'),
  null,cmd('复制调整','Copy edits',copyEdits,has,'Ctrl+C','copy'),
  cmd('粘贴调整','Paste edits',work(pasteEdits),edit&&!!clip,'Ctrl+V','clipboard-paste'),
  cmd('同步到所选照片…','Sync to selection…',work(syncEdits),edit&&marked,'','layers'),
  null,cmd('全选照片','Select all',checkAll,has,'Ctrl+A'),
  cmd('取消选择','Deselect all',()=>{checked.clear();syncChecks()},has&&marked,'Ctrl+Shift+A'),
  null,cmd('保存快照','Save snapshot',work(snapshot),edit,'','image'),
  cmd('重置全部调整…','Reset edits…',()=>confirmEdit('重置全部调整','将清除这张照片的调整、蒙版和 AI 设置。','重置',work(resetAll)),edit,'','rotate-ccw')]
 case 2:return [
  primary('一键调色','Auto style',8,()=>padChoose('style','auto'),'sparkles'),
  tool('调色板','Palette',8,'','palette'),
  primary('自动光线','Auto light',0,()=>autoLight(), 'sun'),
  primary('自动白平衡','Auto white balance',0,()=>autoLight(true),'pipette'),
  null,tool('光色','Light & color',0,'','sliders-horizontal'),tool('曲线','Curves',7,'C','spline'),
  tool('色彩风格','Color styles',1,'','palette'),tool('HDR/RAW','HDR/RAW',5,'H','sun'),
  sub('照片质感','Texture',[texture('标准','Standard','standard'),texture('柔肤','Soft skin','skin')]),
  null,tool('流程','Workflow',4,'','list-checks')]
 case 3:return [
  cmd('上一张','Previous photo',()=>step(-1),has&&sequence.length>1,room==='print'?'':'←'),
  cmd('下一张','Next photo',()=>step(1),has&&sequence.length>1,room==='print'?'':'→'),
  sub('照片评分','Rating',[0,1,2,3,4,5].map(i=>cmd(i?'★'.repeat(i):'无评分',i?'★'.repeat(i):'Unrated',()=>rate(i),edit,String(i),'',ready&&(d.rating||0)===i))),
  cmd(locked?'解锁照片':'锁定照片',locked?'Unlock photo':'Lock photo',toggleProtection,has&&normal&&!lockPending,'',locked?'lock-open':'lock'),
  cmd('设为胶卷封面','Set as roll cover',setAlbumCover,has&&!!loadedAlbum(),'','image'),
  null,cmd('向左旋转','Rotate left',work(()=>rotate(-1)),edit,'','rotate-ccw'),
  cmd('向右旋转','Rotate right',work(()=>rotate(1)),edit,'','rotate-cw'),
  cmd('水平翻转','Flip horizontally',work(()=>update('水平翻转',{flip:!d.flip})),edit,'','flip-horizontal'),
  null,cmd('合并 JPG 和 RAW','Pair JPG and RAW',()=>setPairMode(!$('pairRaw').checked),normal,'','',$('pairRaw').checked),
  sub('切换原片','Source file',['raw','jpg'].map(k=>cmd(k.toUpperCase(),k.toUpperCase(),()=>pickVariant(k),has&&(roll||room==='edit')&&!!pair,'','',!!pair&&pair[k]===active())))]
 case 4:return [
  prefs('通用','General','general','settings'),prefs('显示与性能','Display & performance','preview','monitor'),
  prefs('文件与导出','Files & export','storage','folder-output'),
  cmd('RAW 预览库','RAW preview library',()=>{openPreferences('storage');requestAnimationFrame(()=>$('vaultGroup').scrollIntoView({block:'center'}))},true,'','hard-drive'),prefs('胶片库','Film library','film','film'),prefs('AI 服务','AI services','cloud','cloud'),
  null,sub('界面语言','Language',[['zh','简体中文'],['en','English']].map(([k,label])=>cmd(label,label,()=>{$('language').value=k;$('language').dispatchEvent(new Event('change'))},true,'','',$('language').value===k))),
  check('GPU 快速试色','GPU previews','gpuPreview'),check('减少动态效果','Reduce motion','reduceMotion')]
 case 5:return [
  tool('裁切与构图','Crop & composition',3,'','crop'),tool('蒙版','Masks',6,'M','blend'),
  sub('新建蒙版','New mask',[selectTool('人脸','Face','face'),selectTool('人物','Person','person'),selectTool('天空','Sky','autoSky'),null,selectTool('画笔','Brush','brush'),selectTool('线性渐变','Linear gradient','gradient'),selectTool('径向渐变','Radial gradient','radial'),selectTool('颜色范围','Color range','color')]),
  tool('AI','AI',2,'','sparkles'),null,
  primary('曲线画面取点','Sample curve point',7,()=>chooseProbe('curve'),'spline'),
  primary('指定白平衡','White balance picker',0,()=>chooseProbe('white'),'pipette'),
  primary('涂显影液','Paint developer',0,()=>chooseProbe('wash'),'paintbrush'),
  null,cmd('导入 LUT…','Import LUT…',()=>send({op:'pickCube'}),free),
  cmd('专业调整 · RapidRAW…','Pro adjustments · RapidRAW…',professional,has&&!isBack,'','aperture')]
 case 6:return [
  sub('色彩空间','Color space',[
   prefs('显示与色彩管理…','Display & color management…','preview','monitor'),
   cmd(sheetVisible()?'sRGB · 冲印预览':'Display P3 · '+monitorStatus,sheetVisible()?'sRGB · Print proof':'Display P3 · '+(extended?'HDR':'SDR'),()=>openPreferences('preview'),true,'','',true),
   check('可用时启用 HDR','Use HDR when available','hdrDisplay')
  ]),null,
  sub('胶卷架','Roll library',[shelf('文件夹','Folders','folders'),shelf('照片架','Shelf','rack'),shelf('展开胶卷','Unrolled','lanes'),shelf('列表','List','list')]),
  cmd('收卷','Rewind',()=>closeCoil(),!!coil,'Esc','arrow-left'),
  check('相邻照片预览','Adjacent previews','showSides'),
  null,cmd('适合窗口','Fit to window',work(fit),has,'Ctrl+0','maximize'),
  cmd('实际像素','Actual pixels',work(()=>scaleBy(1/actualZoom())),has,'Ctrl+1','zoom-in'),
  cmd('放大','Zoom in',work(()=>scaleBy(1.25)),has,'Ctrl++'),
  cmd('缩小','Zoom out',work(()=>scaleBy(.8)),has,'Ctrl+−'),
  null,cmd('对比原图','Compare original',work(toggle),has,'\\','columns-2',split),
  cmd('高光与阴影警告','Clipping warning',work(toggleClip),has,'J','',gamutWarning),
  cmd('全屏','Full screen',win('fullscreen'),true,'F11','',fullWindow)]
 case 7:return [
  roomCmd('选片','Select','roll',()=>library(true),normal,'G'),
  roomCmd('调整','Adjust','edit',()=>library(false),has,'E'),
  roomCmd('冲印','Print','print',()=>openLab(),has&&!isBack),
  roomCmd('导出','Export','output',()=>exportBox(),has&&!isBack),
  null,cmd('文件夹侧栏','Folder sidebar',()=>toggleRail(),free&&room==='roll','','',!$('gridview').classList.contains('compact')),
  cmd('导出记录','Export history',()=>showAction($('log'),false),!!$('results').childElementCount),
  null,cmd('最小化','Minimize',win('minimize')),cmd('最大化 / 还原','Maximize / Restore',win('maximize')),
  cmd('全屏','Full screen',win('fullscreen'),true,'F11','',fullWindow)]
 default:return [cmd('键盘快捷键','Keyboard shortcuts',()=>showMenuHelp(false),true,'F1'),
  prefs('显示器与色彩管理','Display & color management','preview','monitor'),
  null,cmd('关于 Luma','About Luma',()=>showMenuHelp(true),true,'','aperture')]
 }
}


function showMenuHelp(about){
 const modal=$('appGuide')
 const rows=about?[
 ['LUMA_RELEASE',menuLang('本地照片编辑与冲印','Photo editing & printing')],
 [menuLang('色彩','Color'),'Display P3 · 16 bit'],
 [menuLang('显示','Display'),device?'WebGPU':'CPU'],
 [menuLang('胶卷','Film'),ribbonPools.get('focus')&&!ribbonPools.get('focus').gl.isContextLost()?'WebGL 2':menuLang('兼容模式','Compatibility')]
 ]:[
 ['F10 · Alt + F',menuLang('打开菜单','Open menu')],['← ↑ ↓ → · Enter',menuLang('选择命令','Navigate menus')],
 ['← / → · Shift + ← / →',menuLang('冲印 · 切换照片 / 相纸','Print · Photo / Paper')],
 ['G · E',menuLang('选片 · 调整','Select · Adjust')],['C · M · H',menuLang('曲线 · 蒙版 · HDR','Curves · Masks · HDR')],
 ['Ctrl + S',menuLang('应用调整','Apply')],['Ctrl + Z / Y',menuLang('撤回 / 重做','Undo / Redo')],
 ['Ctrl + P / E',menuLang('冲印 / 导出','Print / Export')],['F11',menuLang('全屏','Full screen')],['Esc',menuLang('返回 · 收卷','Back · Rewind')]]
 modal.innerHTML='<div class=row><b>'+(about?menuLang('关于 Luma','About Luma'):menuLang('键盘快捷键','Keyboard shortcuts'))+'</b><button aria-label="'+menuLang('关闭','Close')+'">'+ic('x')+'</button></div>'+rows.map(([k,l])=>'<p><kbd>'+k+'</kbd><span>'+l+'</span></p>').join('')
 modal.querySelector('button').onclick=()=>modal.close()
 showAction(modal,false)
}
function trimMenu(level){
 clearTimeout(menuState.timer)
 while(menuState.stack.length>level){
  const n=menuState.stack.pop()
  n._parent.setAttribute('aria-expanded','false');n.remove()
 }
}
function hideMenu(restore=false){
 if(menuState.index<0)return
 trimMenu(0);menuState.index=-1
 $('appMenus').classList.remove('showKeys')
 if(restore)menuState.prior?.focus?.({preventScroll:true})
 menuState.prior=null
}
function popCommands(anchor,items,level,focus=false){
 trimMenu(level)
 const m=el('div','')
 m.className='appPopup';m.setAttribute('role','menu');m.translate=false
 m.setAttribute('aria-label',anchor.innerText);m._parent=anchor
 anchor.setAttribute('aria-expanded','true')
 menuState.stack.push(m)
 for(const x of items){
  if(!x){m.append(document.createElement('hr'));continue}
  const b=el('button','<i>'+(x.checked?ic('check'):ic(x.icon))+'</i><span>'+esc(x.label)+'</span>'+(x.items?ic('chevron-right'):'<kbd>'+esc(x.hint||'')+'</kbd>'))
  b.type='button';b.disabled=!x.ok;b.tabIndex=-1
  b.setAttribute('role',x.checked!=null?'menuitemcheckbox':'menuitem')
  if(x.checked!=null)b.setAttribute('aria-checked',String(!!x.checked))
  if(x.items){
   b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')
   b._expand=focus=>popCommands(b,x.items,level+1,focus)
  }
  b.onpointerenter=()=>{
   clearTimeout(menuState.timer)
   if(b.disabled)return
   if(b.getAttribute('aria-expanded')==='true')return
   if(!menuState.stack[level+1])b.focus({preventScroll:true})
   menuState.timer=setTimeout(()=>{
    if(!b.isConnected)return
    b.focus({preventScroll:true});trimMenu(level+1)
    if(x.items)b._expand(false)
   },x.items?140:125)
  }
  b.onpointerleave=()=>clearTimeout(menuState.timer)
  b.onclick=e=>{
   e.preventDefault()
   if(!b.isConnected)return
   if(b._expand){b._expand(true);return}
   hideMenu();x.run()
  }
  m.append(b)
 }
 document.body.append(m)
 const r=getBox(anchor),box=getBox(m)
 let x=level?r.right-4:r.left,y=level?r.top-5:r.bottom+3
 if(level&&x+box.width>innerWidth-6)x=r.left-box.width+4
 m.style.left=cap(x,5,innerWidth-box.width-5)+'px'
 m.style.top=cap(y,4,innerHeight-box.height-6)+'px'
 if(!reduced())m.animate([{opacity:0,translate:'0 -3px'},{opacity:1,translate:'0 0'}],{duration:102,easing:travelEase})
 if(focus)m.querySelector('button:enabled')?.focus()
}
function openMenu(i,keyboard=false){
 if(document.querySelector('dialog:modal'))return
 if(menuState.index<0)menuState.prior=document.activeElement
 closePhotoMenu()
 i=(i+menuTitles.length)%menuTitles.length;menuState.index=i
 const bar=$('appMenus')
 bar.classList.toggle('showKeys',keyboard)
 popCommands(bar.children[i],fileCommands(i),0,keyboard)
}
function initAppMenus(){
 const bar=$('appMenus')
 const build=()=>{
  hideMenu();bar.replaceChildren()
  menuTitles.forEach(([key,zh,en],i)=>{
   const b=el('button',menuLang(zh,en)+'<small>('+key+')</small>')
   b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')
   b.setAttribute('role','menuitem');b.setAttribute('aria-keyshortcuts','Alt+'+key);b.tabIndex=i? -1:0
   b.onpointerenter=()=>{if(menuState.index>=0&&menuState.index!==i)openMenu(i)}
   b.onpointerdown=e=>{if(e.button===0)e.preventDefault()}
   b.onclick=()=>menuState.index===i?hideMenu():openMenu(i)
   bar.append(b)
  })
 }
 build();$('language').addEventListener('change',build)
 window.addEventListener('pointerdown',e=>{if(!e.target.closest('#appMenus,.appPopup'))hideMenu()},true)
 window.addEventListener('blur',()=>hideMenu())
 window.addEventListener('resize',()=>hideMenu())
 window.addEventListener('wheel',e=>{if(!e.target.closest('.appPopup'))hideMenu()},{capture:true,passive:true})
 window.addEventListener('keydown',e=>{
  if(document.querySelector('dialog:modal')||e.isComposing)return
  const stop=()=>{e.preventDefault();e.stopImmediatePropagation()}
  const letter=e.key.toUpperCase()
  if(e.altKey&&!e.ctrlKey&&!e.shiftKey){
   const n=menuTitles.findIndex(x=>x[0]===letter)
   if(n>=0){stop();openMenu(n,true);return}
  }
  if(e.key==='F10'&&!e.shiftKey){stop();if(menuState.index>=0)hideMenu(true);else openMenu(0,true);return}
  if(menuState.index<0){
   if(e.key==='F11'||e.key==='F1'){
    stop();if(!e.repeat){if(e.key==='F1')showMenuHelp(false);else send({op:'windowCommand',action:'fullscreen'})}
    return
   }
   if(e.target.matches('input,textarea,select')||!e.ctrlKey||e.altKey)return
   let command
   if(e.shiftKey&&letter==='O')command=fileCommands(0)[0]
   else if(e.shiftKey&&letter==='A')command=fileCommands(1).find(x=>x?.hint==='Ctrl+Shift+A')
   else if(['1','0','+','=','-'].includes(e.key)&&!overview){
    const hint={'1':'Ctrl+1','0':'Ctrl+0','+':'Ctrl++','=':'Ctrl++','-':'Ctrl+−'}[e.key]
    command=fileCommands(6).find(x=>x?.hint===hint)
   }
   else if(overview&&e.ctrlKey&&/^[1-4]$/.test(e.key))command=fileCommands(6)[2].items[+e.key-1]
   if(command){stop();if(command.ok)command.run()}
   return
  }
  stop()
  const stack=menuState.stack,last=stack.length-1,menu=stack[last],buttons=[...menu.querySelectorAll('button:enabled')]
  const i=buttons.indexOf(document.activeElement)
  if(e.key==='Escape'||e.key==='Tab'||e.key==='Alt'||e.key==='ArrowLeft'&&last){
   if(last&&e.key!=='Tab'&&e.key!=='Alt'){trimMenu(last);menu._parent.focus()}
   else hideMenu(true)
  }else if(e.key==='ArrowRight'&&buttons[i]?._expand)buttons[i]._expand(true)
  else if(['ArrowRight','ArrowLeft'].includes(e.key))openMenu(menuState.index+(e.key==='ArrowRight'?1:-1),true)
  else if(e.key==='Enter'||e.key===' ')(buttons[i]||buttons[0])?.click()
  else if(e.key==='Home')buttons[0]?.focus()
  else if(e.key==='End')buttons.at(-1)?.focus()
  else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   const k=i===-1?(e.key==='ArrowUp'?buttons.length-1:0):(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length
   buttons[k]?.focus()
  }
 },true)
}

