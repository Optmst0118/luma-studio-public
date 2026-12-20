let browsePath='',browseSeq=0,browserFolder='',rootSignature='',knownCards=null,scanning=false
function sourceButton(icon,label,path,onClick){
 const b=el('button',ic(icon)+'<span class=cut>'+esc(label)+'</span>')
 b.title=path;b.onclick=onClick;return b
}
function openSources(){
 if(room!=='roll')library(true)
 $('gridview').classList.remove('compact')
 send({op:'sources'})
 if(!browsePath&&browserFolder)browse(browserFolder)
}
function browse(path){
 if(!path)return
 $('pathEntry').value=path
 $('loadFolder').disabled=true;$('directories').replaceChildren()
 send({op:'browse',path,key:++browseSeq})
}
function loadDirectory(path=browsePath,deep=$('deep').checked){
 if(!path||scanning)return
 if(busy)return toast('请等待当前任务完成')
 const run=()=>{
  scanning=true;$('loadFolder').disabled=true
  txt('message','正在读取照片…')
  send({op:'loadDirectory',path,deep})
 }
 resolveChanges(run)
}
function ingestSource(v){
 if(v.devices){
  const cards=v.devices.filter(d=>d.card||d.removable)
  const fresh=cards.find(d=>d.card&&!knownCards?.has(d.path))
  knownCards=new Set(cards.map(d=>d.path))
  let signature=JSON.stringify(v.devices)
  if(rootSignature===signature)return
  rootSignature=signature
  const roots=$('devices')
  roots.replaceChildren()
  for(let d of cards){
   const b=sourceButton('camera',(d.card?'相机卡':'可移除磁盘')+' · '+d.drive.slice(0,2),d.path,()=>{
    $('deep').checked=true;browse(d.path)
    if(d.card)loadDirectory(d.path,true)
   })
   b.className='deviceCard';roots.append(b)
  }
  for(const p of v.places)roots.append(sourceButton('folder-closed',p.name,p.path,()=>browse(p.path)))
  for(const p of v.devices.filter(x=>!x.removable))roots.append(sourceButton('hard-drive',p.drive,p.drive,()=>browse(p.drive)))
  if(fresh&&!isBack){
   if(room==='roll'&&!scanning){$('deep').checked=true;browse(fresh.path);$('gridview').classList.remove('compact')}
   toast('已识别存储卡 · '+fresh.drive)
   if(!files.length&&room==='roll'&&!busy)loadDirectory(fresh.path,true)
  }else if(!browsePath&&!browserFolder&&v.places[0])browse(v.places[0].path)
 }
 if(v.browser&&v.browseKey===browseSeq){
  const {path,parent,folders,count}=v.browser
  browsePath=path
  const pathBox=$('pathEntry');pathBox.value=path;pathBox.title=path;pathBox.scrollLeft=pathBox.scrollWidth
  $('parentDir').disabled=path===parent;$('parentDir').onclick=()=>browse(parent)
  const box=$('directories')
  box.replaceChildren(...folders.map(name=>{
   const full=path+(path.endsWith('\\')?'':'\\')+name
   const b=sourceButton('folder-closed',name,full,()=>browse(full))
   const pick=el('button',ic('folder-input'));pick.title='直接打开 '+name
   pick.onclick=()=>loadDirectory(full)
   const line=document.createElement('div');line.append(b,pick);return line
  }))
  box.scrollTop=0
  if(!folders.length)box.textContent=count?'此处有 '+count+' 张照片':'没有子文件夹'
  $('loadFolder').disabled=scanning
  $('loadFolder').innerHTML=ic('folder-input')+'打开此文件夹'+(count?' · '+count:'')
 }
 if(v.browseError&&v.browseKey===browseSeq){$('directories').textContent=v.browseError;$('parentDir').disabled=false}
 if(v.scanFailed||v.items||v.error||v.note&&scanning&&v.note.includes('导入')){
  scanning=false;$('loadFolder').disabled=!browsePath
  if(v.scanFailed){toast(v.scanFailed);txt('message',v.scanFailed)}
  if(v.items){
   browserFolder=v.origin||v.folder
   if(!isBack&&(!browsePath||v.replace))browse(browserFolder)
   txt('message','就绪')
  }
 }
}
function initFolders(){
 $('pathEntry').onkeydown=e=>{if(e.key==='Enter')browse(e.target.value.trim())}
 setInterval(()=>{if(!isBack)send({op:'sources'})},4000)
}
