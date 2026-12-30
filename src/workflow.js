let room='edit',rollRenderTimer,printMode=false,printSource='',lastGrade=0
function goRoom(next){
 if(next!==room){clearArrival();paperVeil?.remove();paperVeil=null;resetDelivery();if(room==='edit')freeCrop();if(padGesture)endPad();finishProbe();clearProbe();matteRequest=null}
 if(cutGesture)endCut({},true)
 closePhotoMenu()
 if(id){moveStrip(next);startRoom(next)}
 if(next!=='output'){
  $('export').close();printMode=false;document.body.classList.remove('printing','mountedPrint')
 }
 if(next!=='print'&&!(next==='output'&&printMode)){
  $('labButton').classList.remove('waiting');labPhoto=null;refreshProof=false;pageSource=reelSource=null;$('paperDialog').close()
 }
 if(next==='output'&&room!=='output')outputOrigin=room
 room=next;queueMasks();syncFlowDock();$('outputFinish').hidden=true
 if(room==='edit'&&panel===3)prepareCrop()
 warmSurfaces()
 if(next==='edit'&&panelStale)showPanel()
 $('goBack').hidden=room==='roll'
 const label=room==='edit'||(room==='output'&&outputOrigin==='roll')?'选片':room==='output'&&outputOrigin==='print'?'冲印':'调整'
 txt('goBackLabel',label);$('goBack').title='返回'+label+' · Esc'
 document.body.dataset.room=next
 for(const [key,name] of Object.entries({lib:'roll',edit:'edit',labButton:'print',exportBtn:'output'})){
  $(key).classList.toggle('on',next===name);$(key).setAttribute('aria-current',next===name?'page':'false')
 }
 $('contactInfo').hidden=$('gridview').hidden=next!=='roll'
 albumActions();scheduleStripLooks();queueWings()
 if(next!=='roll'&&$('strip')._windowed)showFilmFrame('strip')
 if(files.length>144)requestFilmThumbs()
 if(next==='roll'&&!overview){tiles();if($('rollCanvas').dataset.photo!==id||$('rollCanvas').dataset.render!==String(seq)||$('rollCanvas').hidden)updateRoll(true);if(id)showFilmFrame('grid')}
 if(next==='edit'||next==='output'){
  requestAnimationFrame(()=>{if(!id||room!==next)return;if(!resetView)fit();else if(room==='edit')updateArrival(active())})
 }
}
function toggleSelection(){
 if(!id)return
 if(checked.has(id))checked.delete(id);else checked.add(id)
 syncChecks()
}
function updateRoll(paint=false){
 if(room!=='roll'||overview)return
 queueWings()
 const f=active()
 syncImport()
 txt('rollTotal',sequence.length+' 帧');pairChoice(f)
 $('develop').disabled=!f;$('pickToggle').disabled=!f
 updateCutActions()
 if(!f)return
 txt('frameNumber','№  '+String(sequence.indexOf(f)+1).padStart(3,'0'))
 txt('rollName',f.name);$('rollName').title=f.file
 txt('rollSpecs',f.w?f.w+' × '+f.h+'    /    '+(f.w*f.h/1e6).toFixed(1)+' MP':'读取中…')
 txt('rollExif',f.meta||'')
 $('rollStars').innerHTML=$('stars').innerHTML
 txt('rollNotes',[d.film||d.rollLook?.params?.film?currentFilmName()[0]:'',d.hdr?'HDR':'',d.masks?.length?d.masks.length+' 层蒙版':'',changed(f)?'有待应用调整':''].filter(Boolean).join('   ·   '))
 const thumb=$('rollPreview'),c=$('rollCanvas')
 if(thumb.dataset.key!==id||(!thumb.hasAttribute('src')&&f.thumb)){
  const current=id,show=()=>{
   if(id!==current||room!=='roll'||c.dataset.photo===current&&!c.hidden)return
   thumb.hidden=false;c.hidden=true;queueWings();resumeTravel()
  }
  thumb.dataset.key=current
  if(f.thumb){
   thumb.onload=show
   thumb.src='/'+current+'-hd.jpg'
   if(usable(thumb))show()
  }else thumb.removeAttribute('src')
 }
 if(paint&&sampleBuffer&&seq===ticket){
  const surface=transferSurface(),scale=Math.min(1,Math.max(1080,document.querySelector('.lightTable').clientHeight*devicePixelRatio*1.35)/Math.max(surface.width,surface.height))
  c.width=Math.max(1,Math.round(surface.width*scale));c.height=Math.max(1,Math.round(surface.height*scale))
  const g=c.getContext('2d',{colorSpace:'display-p3'})
  g.imageSmoothingQuality='high';g.drawImage(surface,0,0,c.width,c.height)
  if(c.dataset.photo!==id){c.dataset.photo=id;revealPhoto(c)}
  c.dataset.render=String(seq);c.hidden=false;thumb.hidden=true
 }
}
function togglePaperExport(){
 printMode=$('printCheck').checked
 document.body.classList.toggle('printing',printMode)
 if(printMode){
  $('paperDialog').show()
  if(printSource!==id||!pageSource){
   refreshProof=true;loadNote(id)
   if(seq===ticket&&sampleBuffer&&!lastFast)refreshPrintSource()
   else{previewOnPaper(active());if(seq===ticket)render()}
  }else layoutPage()
 }
 else $('paperDialog').close()
 $('range').disabled=false
 const contact=contactMode&&printMode
 txt('printLabel',contact?'使用接触印样 · '+sheetRows().length+' 帧':'使用冲印排版 · 当前照片')
 $('names').hidden=isBack||contact
 $('range').parentNode.hidden=true
 if(contact){sheetIndex=0;layoutPage()}
 $('grades').hidden=printMode||isBack
 $('customExport').hidden=printMode||gradeIndex!==3||isBack
 summary();queueWings()
}
function pageSelect(f){
 if(room==='output'&&printMode&&contactMode)return
 if(f.id===id||styleSaving||room==='output'&&busy)return
 resetDelivery()
 if(styleDraft&&(f.locked||frameFolder(f)!==styleDraft.folder))return leaveStyle(()=>pageSelect(f))
 if(sheetVisible()){flushPosition();flushNote()}
 openFile(f)
 if(id!==f.id)return
 if(sheetVisible()){
  refreshProof=true;prepareFrame(f);loadNote(id);frameControls(catalog[+$("paper").value].window)
  if(printMode){$('submit').disabled=true;txt('submit','正在读取照片…');$('customTitle').value=''}
  previewOnPaper(f)
  return
 }
 if(room==='output'){
  $('customTitle').value='';summary()
 }
}
function stepInOrder(n){
 const rows=room==='roll'?gridRows:sequence
 let f=adjacent(rows,rows.indexOf(active()),n)
 if(f){stepDirection=n;try{pageSelect(f)}finally{stepDirection=0}if(room==='roll')showFilmFrame('grid')}
}
function workflowReady(){
 outputReady();initActions();initPhotoMenu();initCuts();setupPaperSwipe();bindFrame();bindFinish();initFolders();initRolls();initAlbums();initMotion()
 $('grid').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();library(false)}})
 $('workflow').addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter')e.stopPropagation()})
 goRoom('roll')
}

function glide(node){
 if(!node||reduced())return
 node.animate([{opacity:.48,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:225,easing:'cubic-bezier(.16,.76,.25,1)'})
}
