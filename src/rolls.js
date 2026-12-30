let rollRoot='',rollList=[],cardSources=[],importState=null
function syncImport(){
 const n=checked.size||+!!id
 $('bringIn').hidden=!n||isBack
 cutLabel($('bringIn'),(loadedAlbum()?'复制到其他胶卷':'装入胶卷')+' · '+n+' 张')
}
function visitRoot(){
 if(!rollRoot){send({op:'rolls'});return}
 albumHome();openSources();browse(rollRoot)
}
function selectRollFolder(path){
 const active=rollList.findIndex(r=>r.path.toLowerCase()===path?.toLowerCase())
 const source=String(path||'').replace(/[\\/]+$/,'').split(/[\\/]/).pop()
 txt('rollTitle',active<0?source||'底片':rollList[active].name);$('rollTitle').title=path||''
 $('collection').classList.toggle('looseFrames',active<0);albumActions()
 $('rollTitle').setAttribute('translate',active<0&&!source?'yes':'no')
}
function coverThumb(k){
 document.querySelectorAll('[data-cover="'+k+'"]').forEach(im=>im.src='/'+k+'-hd.jpg')
}
function receiveRolls(v){
 if(v.rollEnd){receiveRollEnd(v);return true}
 if(v.albumInfo||v.rollPicked){receiveAlbum(v);return true}
 if(v.rollError){toast(v.rollError);return true}
 if(v.rollList){
  const previous=new Map(rollList.map(r=>[r.path,r]));for(const item of v.rollList){const prior=previous.get(item.path);if(prior&&prior.modified===item.modified&&prior.merged===$('pairRaw').checked)Object.assign(item,prior,{stockLook:item.stockLook});item.merged=$('pairRaw').checked}
  rollList=v.rollList;rollRoot=v.rollRoot;txt('importPath',rollRoot)
  albumGeneration=v.generation;renderAlbumList();if(coil){const open=rollList.find(r=>r.path===coil.r.path);if(open){coil.r=open;layoutCoil()}else closeCoil(true)}selectRollFolder(browserFolder);rollArrived();return true
 }
 if(v.rollProgress!=null){
  if(importState?.splice){cutProgress(v);return true}
  $('transferMeter').value=v.rollProgress
  txt('transferStatus',(v.rollProgress+1)+' / '+v.total+'　'+v.filename)
  return true
 }
 if(v.rollDone){finishImport(v);return true}
 return false
}
function showImport(empty=false,chosen='',picked=null){
 if(!chosen&&!picked&&!empty&&cardToRoll)chosen=cardToRoll
 if(!rollRoot){send({op:'rolls'});return toast('请等待图片文件夹就绪')}
 if(busy||scanning||pendingSave)return toast('请等待当前操作完成')
 const frames=picked?pickedExposures(picked):empty?[]:pickRows()
 const rows=picked||originalsFor(frames)
 if(!empty&&!rows.length)return toast('请先选片')
 const run=()=>{
  savePreferences()
  const card=!picked&&rows.length&&rows.every(f=>cardSources.some(r=>String(f.file||'').toLowerCase().startsWith(r)))
  importState={empty,rows,card,picked:!!picked,move:false,running:false}
  txt('transferTitle',empty?'新建胶卷':'装入胶卷')
  $('transferThumbs').hidden=$('fromLine').hidden=$('importMethods').hidden=empty
  $('transferThumbs')._choice=''
  $('transferThumbs').replaceChildren(...frames.slice(0,7).map(f=>{
   const im=new Image();im.dataset.cover=f.id;im.title=f.file
   if(f.thumb)im.src='/'+f.id+'-hd.jpg'
   return im
  }))
  txt('transferSummary',(card?'相机卡':'已选')+' · '+frames.length+' 帧'+(frames.length!==rows.length?' · '+rows.length+' 个文件':''))
  const target=$('targetRoll')
  target.replaceChildren(new Option('新建胶卷',''),...rollList.map(r=>new Option(r.name,r.name)))
  target.value=chosen||''
  for(const opt of Array.from(target.options).slice(1))opt.setAttribute('translate','no')
  const date=new Date(),day=[date.getFullYear(),date.getMonth()+1,date.getDate()].map(x=>String(x).padStart(2,'0')).join('.')
  let n=1,name=day
  while(rollList.some(r=>r.name===name))name=day+' · '+ ++n
  $('newRoll').value=name
  $('selectRoll').hidden=empty||!rollList.length
  $('transferOptions').hidden=false
  $('moveToRoll').hidden=!card
  $('transferMeter').hidden=true
  $('transferSubmit').hidden=$('transferClose').disabled=$('transferCancel').disabled=false
  txt('transferLog','');txt('transferStatus','');txt('transferCancel','取消')
  setMove(false)
  $('transferSubmit').onclick=runImport
  showAction($('loadRoll'),false)
  if(!chosen)$('newRoll').select()
 }
 if(empty)run()
 else resolveChanges(run)
}
function setMove(move){
 importState.move=!!(move&&importState.card)
 $('agreeMove').checked=false
 $('copyToRoll').classList.toggle('on',!importState.move)
 $('moveToRoll').classList.toggle('on',importState.move)
 $('moveConfirm').hidden=!importState.move
 updateImport()
}
function updateImport(){
 importReel()
 const name=$('targetRoll').value||$('newRoll').value.trim()
 $('newRoll').hidden=!!$('targetRoll').value
 txt('transferPath',rollRoot+'\\'+name)
 const valid=name&&!/[\\/:*?"<>|]/.test(name)&&!name.startsWith('.')&&!name.endsWith('.')
 const duplicate=!$('targetRoll').value&&rollList.some(r=>r.name.toLowerCase()===name.toLowerCase())
 txt('transferStatus',duplicate?'已有同名胶卷，请选择已有胶卷':valid?'':'请使用有效的胶卷名称')
 $('transferSubmit').disabled=duplicate||!valid||importState.move&&!$('agreeMove').checked
 txt('transferSubmit',importState.empty?'创建':importState.move?'确认移动':'开始复制')
}
function runImport(){
 if(!importState||busy||importState.running||$('transferSubmit').disabled)return
 const {rows,move} = importState
 const name=$('targetRoll').value||$('newRoll').value.trim()
 if(move&&!$('agreeMove').checked)return
 importState.running=busy=true;job='import'
 importState.name=name;feedReel()
 $('transferClose').disabled=$('transferSubmit').hidden=$('transferOptions').hidden=true
 $('transferMeter').max=Math.max(1,rows.length);$('transferMeter').value=0;$('transferMeter').hidden=false
 txt('transferStatus','正在准备…')
 send({op:'rollTransfer',picked:importState.picked,ids:rows.map(f=>f.id),name,create:!$('targetRoll').value,move,confirmed:move&&$('agreeMove').checked})
}
function finishImport(v){
 if(!importState)return
 const {name,rows,move,empty}=importState;cardToRoll=''
 importState.running=busy=false;job=''
 // Large drops should not make a synchronous storage request per paper per file.
 const keyed=v.links.length>24?new Map(v.links.map(([old,key])=>[old,key])):null
 if(keyed){
  try{
   for(const storedKey of Object.keys(localStorage)){
    const match=/^luma\.(?:frame|note)\.([a-f0-9]{20})(?:-\d+)?$/.exec(storedKey)
    if(!match||!keyed.has(match[1]))continue
    const src=storedKey.slice(5),data=stored(src)
    if(data)storeLocal(src.replace(match[1],keyed.get(match[1])),data)
   }
  }catch{toast('部分相纸设置未能复制')}
 }
 for(const [old,key,file] of v.links){
  if(!keyed)for(const src of ['note.'+old,...catalog.map((_,n)=>'frame.'+old+'-'+n)]){
   const data=stored(src)
   if(data)storeLocal(src.replace(old,key),data)
  }
  if(v.removed){
   const f=files.find(f=>f.id===old)
   if(!f)continue
   if(checked.delete(old))checked.add(key)
   if(id===old)id=key
   f.id=key;f.file=file;f.name=file.split('\\').pop();f.thumb=false
  }
 }
 if((v.links.length||v.created)&&v.folder)windingPath=albumPath(v.folder)
 if(importState.splice){finishCut(importState.splice,v);return}
 if(v.removed){tiles();openFile(active());send({op:'rollThumbs',ids:v.links.map(r=>r[1])})}
 const ok=v.links.length>0||v.created
 txt('transferTitle',v.cancelled?'导入已停止':ok?(empty?'胶卷已建好':'已装入胶卷'):'导入未完成')
 txt('transferStatus',empty?'':('已复制 '+v.links.length+' / '+rows.length+' 个文件'+(move?' · 已移除卡上原件 '+v.removed+' 张':'')))
 txt('transferLog',[v.folder,...v.issues].filter(Boolean).join('\n'))
 $('transferClose').disabled=$('transferCancel').disabled=false
 $('transferMeter').value=v.links.length;$('transferMeter').hidden=empty
 $('transferSubmit').hidden=!ok;$('transferSubmit').disabled=false
 txt('transferCancel','完成');txt('transferSubmit',v.links.length?'打开胶卷':'查看胶卷')
 $('transferSubmit').onclick=()=>{
  $('loadRoll').close()
  if(v.links.length){$('loadRoll').onclose=null;loadDirectory(v.folder)}
  else albumHome()
 }
 if(ok){
  feedReel()
  if(empty)albumHome()
  else if(v.links.length&&albumPath(currentFolder)===albumPath(v.folder)){
   $('loadRoll').onclose=()=>{ $('loadRoll').onclose=null;if(!scanning)loadDirectory(v.folder) }
  }
 }
}
function initRolls(){
 $('newRoll').oninput=$('targetRoll').onchange=$('agreeMove').onchange=updateImport
 $('transferClose').onclick=$('transferCancel').onclick=()=>{
  if(importState?.running){$('transferCancel').disabled=true;txt('transferStatus','正在停止…');send({op:'cancel'})}
  else $('loadRoll').close()
 }
 $('loadRoll').oncancel=e=>{if(importState?.running)e.preventDefault()}
}
