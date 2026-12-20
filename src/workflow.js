let room='edit',rollRenderTimer,printMode=false,printSource='',lastGrade=0
function goRoom(next){
 const prev=room
 if(next!=='output'){
  $('export').close();printMode=false;document.body.classList.remove('printing')
 }
 if(next!=='print'&&!(next==='output'&&printMode)){
  labPhoto=null;$('paperDialog').close()
 }
 if(next==='output'&&room!=='output')outputOrigin=room
 room=next;$('goBack').hidden=room==='roll'
 const label=room==='edit'||(room==='output'&&outputOrigin==='roll')?'选片':room==='output'&&outputOrigin==='print'?'冲印':'调整'
 txt('goBackLabel',label);$('goBack').title='返回'+label+' · Esc'
 document.body.dataset.room=next
 for(const [key,name] of Object.entries({lib:'roll',edit:'edit',labButton:'print',exportBtn:'output'})){
  $(key).classList.toggle('on',next===name);$(key).setAttribute('aria-current',next===name?'page':'false')
 }
 $('contactInfo').hidden=$('gridview').hidden=next!=='roll'
 if(next==='roll'){tiles();updateRoll(true)}
 if(prev!==next)glide(next==='roll'?$('collection'):next==='edit'?document.querySelector('aside'):next==='print'?$('paperReel'):$('export'))
 if(next==='edit'||next==='output'){
  requestAnimationFrame(()=>{if(id&&!resetView)fit()})
 }
}
function toggleSelection(){
 if(!id)return
 if(checked.has(id))checked.delete(id);else checked.add(id)
 syncChecks()
}
function updateRoll(paint=false){
 if(room!=='roll')return
 const f=active()
 txt('rollTotal',files.length+' 帧')
 $('multiPrint').hidden=checked.size<2;$('sheetGo').hidden=files.length<2;$('batchGo').hidden=!checked.size;txt('batchGo','导出已选 · '+checked.size+' 张')
 $('develop').disabled=!f;$('pickToggle').disabled=!f
 txt('pickToggle',checked.has(id)?'已选入 ✓':'选入批次')
 if(!f)return
 txt('frameNumber','FRAME  '+String(files.indexOf(f)+1).padStart(3,'0'))
 txt('rollName',f.name);$('rollName').title=f.file
 txt('rollSpecs',f.w?f.w+' × '+f.h+'    /    '+(f.w*f.h/1e6).toFixed(1)+' MP':'读取中…')
 txt('rollExif',f.meta||'')
 $('rollStars').innerHTML=$('stars').innerHTML
 txt('rollNotes',[d.film?stockPairs[d.film][0]:'',d.hdr?'HDR':'',d.masks?.length?d.masks.length+' 层蒙版':'',changed(f)?'有待应用调整':''].filter(Boolean).join('   ·   '))
 const thumb=$('rollPreview'),c=$('rollCanvas')
 if(thumb.dataset.key!==id||(!thumb.hasAttribute('src')&&f.thumb)){
  thumb.dataset.key=id;thumb.hidden=false;c.hidden=true
  if(f.thumb)thumb.src='/'+id+'.jpg';else thumb.removeAttribute('src')
 }
 if(paint&&sampleBuffer&&seq===ticket){
  const {bytes,W,H}=sampleBuffer,scale=Math.min(1,850/Math.max(W,H))
  c.width=Math.round(W*scale);c.height=Math.round(H*scale)
  const data=new ImageData(c.width,c.height,{colorSpace:'display-p3'})
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
   const to=4*(y*c.width+x),i=4*(Math.floor(y/scale)*W+Math.floor(x/scale))
   for(let j=0;j<3;j++)data.data[to+j]=bytes[i+j]/257
   data.data[to+3]=255
  }
  c.getContext('2d',{colorSpace:'display-p3'}).putImageData(data,0,0)
  c.hidden=false;thumb.hidden=true
 }
}
function togglePaperExport(){
 printMode=$('printCheck').checked
 document.body.classList.toggle('printing',printMode)
 if(printMode){$('range').value=printBatch()?'checked':'one';$('paperDialog').show();layoutPage()}
 else $('paperDialog').close()
 $('range').disabled=printMode&&contactMode
 const contact=contactMode&&printMode
 txt('printLabel',contact?'使用接触印样 · '+sheetRows().length+' 帧':'使用冲印排版 · 当前照片')
 $('names').hidden=isBack||contact
 $('range').parentNode.hidden=contact
 $('grades').hidden=printMode||isBack
 $('customExport').hidden=printMode||gradeIndex!==3||isBack
 summary()
}
function pageSelect(f){
 if(room==='output'&&printMode)return
 if(f.id!==id)openFile(f)
 if(room==='print')openLab()
 if(room==='output'){
  $('customTitle').value='';$('range').value='one';summary()
 }
}
function stepInOrder(n){
 const rows=room==='roll'?visible():files
 let f=rows[rows.indexOf(active())+n]
 if(f){pageSelect(f);if(room==='roll')$('grid').querySelector('.sel')?.scrollIntoView({block:'nearest'})}
}
function workflowReady(){
 setupPaperSwipe();bindFrame();initFolders()
 $('grid').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();library(false)}})
 $('workflow').addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter')e.stopPropagation()})
 goRoom('roll')
}

function glide(node){
 if(!node||reduced())return
 node.animate([{opacity:.48,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:225,easing:'cubic-bezier(.16,.76,.25,1)'})
}
