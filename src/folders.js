let browsePath='',browseSeq=0,browserFolder='',rootSignature='',knownCards=null,scanning=false
function sourceButton(icon,label,path,onClick){
 const b=el('button',ic(icon)+'<span class=cut>'+esc(label)+'</span>')
 b.title=path;b.onclick=onClick;return b
}
function openSources(){
 if(room!=='roll')library(true)
 toggleRail(true)
 send({op:'sources'})
 if(!browsePath&&browserFolder)browse(browserFolder)
}
let browseAuto=0,directoryTicket=0,canReplaceScan=false
function browse(path,auto=false){
 if(!path)return
 $('pathEntry').value=path
 browseAuto=auto?browseSeq+1:0
 $('directories').replaceChildren()
 send({op:'browse',path,key:++browseSeq})
}
function loadDirectory(path=browsePath,before){
 if(!path)return
 if(scanning&&(!canReplaceScan||before))return
 if(busy)return toast('请等待当前任务完成')
 const run=()=>{
  before?.();scanning=true;canReplaceScan=!before
  txt('message','正在读取照片…')
  send({op:'loadDirectory',path,scanKey:++directoryTicket})
 }
 resolveChanges(run)
}
function ingestSource(v){
 if(v.emptyFolder){browse(v.emptyFolder,true);return}
 if(v.devices){
  const cards=v.devices.filter(d=>d.card||d.removable)
  cardSources=cards.map(d=>(d.removable?d.drive:d.path).toLowerCase().replace(/\\?$/,'\\'));syncImport()
  const fresh=cards.find(d=>d.card&&!knownCards?.has(d.path))
  knownCards=new Set(cards.map(d=>d.path))
  let signature=JSON.stringify(v.devices)
  if(rootSignature===signature)return
  rootSignature=signature
  const roots=$('devices')
  roots.replaceChildren()
  for(let d of cards){
   const b=sourceButton('camera',(d.card?'相机卡':'可移除磁盘')+' · '+d.drive.slice(0,2),d.path,()=>{
    browse(d.path,true)
   })
   b.className='deviceCard';roots.append(b)
  }
  for(const p of v.places)roots.append(sourceButton('folder-closed',p.name,p.path,()=>browse(p.path,true)))
  for(const p of v.devices.filter(x=>!x.removable))roots.append(sourceButton('hard-drive',p.drive,p.drive,()=>browse(p.drive,true)))
  if(fresh&&!isBack){
   if(room==='roll'&&!scanning){browse(fresh.path,!files.length&&!busy&&!!cardToRoll);toggleRail(true)}
   toast('已识别存储卡 · '+fresh.drive)
  }else if(!browsePath&&!browserFolder&&v.places[0])browse(v.places[0].path)
 }
 if(v.browser&&v.browseKey===browseSeq){
  const {path,parent,folders,count}=v.browser
  browsePath=path
  const pathBox=$('pathEntry');pathBox.value=path;pathBox.title=path;pathBox.scrollLeft=pathBox.scrollWidth
  $('parentDir').disabled=path===parent;$('parentDir').onclick=()=>browse(parent,true)
  const box=$('directories')
  box.replaceChildren(...folders.map(name=>{
   const full=path+(path.endsWith('\\')?'':'\\')+name
   const b=sourceButton('folder-closed',name,full,()=>browse(full,true))
   const line=document.createElement('div');line.append(b);return line
  }))
  box.scrollTop=0
  if(!folders.length)box.textContent=count?'此处有 '+count+' 张照片':'没有子文件夹'
  if(v.browseKey===browseAuto){
   browseAuto=0
   if(count)loadDirectory(path)
   else clearFolderView(path)
  }
 }
 if(v.browseError&&v.browseKey===browseSeq){$('directories').textContent=v.browseError;$('parentDir').disabled=false}
 if(v.scanFailed||v.items||v.error||v.note&&scanning&&v.note.includes('导入')){
  scanning=false;canReplaceScan=false
  if(v.scanFailed){shelfPick=null;albumLanding=null;toast(v.scanFailed);txt('message',v.scanFailed)}
  if(v.items){
   browserFolder=v.origin||v.folder
   selectRollFolder(browserFolder)
   if(!isBack&&!browseAuto&&albumPath(browsePath)!==albumPath(browserFolder))browse(browserFolder)
   txt('message','就绪')
  }
 }
}
function initFolders(){
 $('pathEntry').onkeydown=e=>{if(e.key==='Enter')browse(e.target.value.trim(),true)}
 setInterval(()=>{if(!isBack)send({op:'sources'})},4000)
}

function clearFolderView(path){
 if(isBack||busy)return
 resolveChanges(()=>{
  if(albumPath(path)!==albumPath(browsePath))return
  directoryTicket++;scanning=false;canReplaceScan=false
  if(coil)closeCoil(true)
  flush();endFlight();stopFilmMotion();clearTimeout(rollRenderTimer)
  ++ticket;id='';d={};files=[];sequence=[];checked.clear();currentFolder=browserFolder=path
  overview=false;sampleBuffer=null;renderedId='';panelStale=true
  $('rollPreview').hidden=$('rollCanvas').hidden=$('photo').hidden=$('loading').hidden=true
  $('rollPreview').removeAttribute('src');$('rollPreview').dataset.key=''
  for(const key of ['rollName','rollSpecs','rollExif','rollNotes','frameNumber','rollStars'])txt(key,'')
  $('search').value='';$('rating').value='0';txt('foldername',path)
  txt('folderVacant',$('directories').querySelector('button')?'本层没有照片，打开左侧子文件夹查看':'本层没有照片')
  $('folderVacant').hidden=false;txt('message','就绪');$('foldername').title=path
  selectRollFolder(path);goRoom('roll');updateRoll()
 })
}
