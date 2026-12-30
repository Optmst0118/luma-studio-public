let overview=true,albumGeneration=0,sourceAlbum='',cardToRoll='',albumLanding=null,filmAnimations=[],currentFolder='',resumeAlbum=false
const albumPath=p=>String(p||'').replaceAll('/','\\').replace(/\\+$/,'').toLowerCase()
function loadedAlbum(){
 return rollList.find(r=>albumPath(r.path)===albumPath(currentFolder))
}
function albumActions(){
 syncTransport()
 const home=overview&&room==='roll',r=loadedAlbum()
 document.body.classList.toggle('albumHome',home)
 document.body.classList.toggle('hasSequence',sequence.length>1&&$('showSides').checked);queueWings()
 $('albumPage').hidden=!home;$('collection').hidden=home
 $('goBack').hidden=home
 if(!home&&room==='roll'){txt('goBackLabel','胶卷总览');$('goBack').title='收卷 · Esc'}
 $('folder').hidden=isBack||room==='print'||room==='output'
 txt('rollAction',r&&!home?'添加到本卷':'新建胶卷')
 $('folder').setAttribute('aria-label',r&&!home?'添加到本卷':'新建胶卷')
 $('folder').title=r&&!home?'添加到「'+r.name+'」':'新建胶卷'
 $('setCover').hidden=!r||!id
 $('allAlbums').classList.toggle('on',home)
 const selected=$('railAlbums').querySelector('.on')
 if(selected&&selected!==r?.railButton)selected.classList.remove('on')
 if(r?.railButton)r.railButton.classList.toggle('on',!home)
 for(const key of ['edit','labButton','exportBtn'])$(key).disabled=!id||home
}
function chooseAlbumSource(create=false,chosen=''){
 if(styleDraft)return leaveStyle(()=>chooseAlbumSource(create,chosen))
 if(busy||scanning)return toast('请等待当前操作完成')
 if(!rollRoot){send({op:'rolls'});return toast('请等待图片文件夹就绪')}
 sourceAlbum=chosen||(create||overview?'':loadedAlbum()?.name||'')
 txt('albumSourceTitle',sourceAlbum?'添加到本卷':'新建胶卷')
 $('intoAlbum').hidden=!sourceAlbum;txt('intoAlbum',sourceAlbum)
 $('newTextImage').hidden=$('emptyAlbum').hidden=!!sourceAlbum
 $('albumSources').showModal()
}
function pickAlbumSource(op){
 $('albumSources').close()
 if(op==='empty')return showImport(true)
 if(op==='card'){
  cardToRoll=sourceAlbum
  openSources()
  const b=document.querySelector('#devices .deviceCard')
  if(b)b.click()
  else toast('请插入存储卡')
  return
 }
 send({op,target:sourceAlbum})
}
function receiveAlbum(v){
 if(v.rollPicked)return showImport(false,v.target,v.rollPicked)
 if(v.generation!==albumGeneration)return
 const roll=rollList.find(r=>r.path===v.albumInfo)
 if(!roll)return
 Object.assign(roll,v)
 if(coil?.r.path===roll.path){coil.r=roll;layoutCoil()}
 if(roll.lane&&v.count!=null)roll.lane._range=''
 paintAlbum(roll);updateLane(roll)
 const sort=$('albumSort').value
 if(sort==='count'&&v.count!=null||sort==='capture'&&v.dates)scheduleShelfSort()
}
function paintAlbum(r){
 updateRailAlbum(r)
 const card=r.card
 if(!card)return
 dressRoll(r)
 const pic=card.querySelector('.coverPrint img'),date=card.querySelector('time'),size=card.querySelector('small')
 const cover=r.count===0?'':stored('cover.'+r.path)||r.cover
 if(!cover){pic.hidden=true;pic.classList.remove('loaded');pic.removeAttribute('src');delete pic.dataset.key}
 if(cover&&pic.dataset.key!==cover){
  pic.hidden=false;pic.classList.remove('loaded')
  pic.dataset.key=cover
  pic.onload=()=>{pic.hidden=false;pic.classList.add('loaded')}
  pic.onerror=()=>{
   if(r._coverUrl){r._coverUrl='';refreshCover(r,cover);return}
   if(pic.dataset.key===r.cover||!r.cover){pic.hidden=true;pic.classList.remove('loaded');delete pic.dataset.key;return}
   storeLocal('cover.'+r.path,null);pic.dataset.key=r.cover;refreshCover(r,r.cover);updateRailAlbum(r)
  }
  pic.src='/'+cover+'-hd.jpg'
 }
 refreshCover(r,cover)
 size.textContent=r.count==null?'···':r.count+' 张'
 let dates=r.dates
 if(r.temp)date.textContent='上次选片'
 else if(r.unavailable)date.textContent='暂不可用'
 else if(!r.count&&r.count===0)date.textContent='空胶卷'
 else if(dates?.length){
  const [a,b]=dates
  date.textContent=a.replaceAll('-','.')+(a===b?'':' – '+(b.startsWith(a.slice(0,4))?b.slice(5):b).replaceAll('-','.'))
  date.title='拍摄日期'
 }else date.textContent=r.fileDate?'文件日期 · '+r.fileDate.replaceAll('-','.'):dates?'无拍摄日期':'读取中…'
}
function setAlbumCover(){
 const r=loadedAlbum()
 if(!r||!id)return
 storeLocal('cover.'+r.path,id);paintAlbum(r)
 toast('已设为胶卷封面')
}
function loadAlbum(r,startKey='',anchor=null){
 if(scanning||busy)return
 if(r.unavailable)return toast('文件夹不可用或存储卡已移除')
 if(r.count===0)return chooseAlbumSource(false,r.name)
 const begin=()=>{
  const shell=coil?.core||anchor?.closest('.railThumb')?.querySelector('.cartridge')||r.card.querySelector('.albumSleeve')
  albumLanding=coil&&anchor?.closest('.coilRow')?{coil,anchor}:anchor?.closest('.railThumb')?{local:true}:{frame:getBox(anchor||r.card.querySelector('.coverPrint')),shell:getBox(shell)}
  shelfPick=startKey
 }
 if(r.temp||loadedAlbum()===r&&r.count===sequence.length&&!resumeAlbum){
  begin();if(startKey){const picked=files.find(f=>f.id===startKey);if(picked)openFile(mainFrame(picked))}shelfPick=null;showFrames();return
 }
 loadDirectory(r.path,begin)
}
function showFrames(reuse=false){
 if(coil&&albumLanding?.coil===coil)return editCoilFrame(coil,albumLanding.anchor)
 coilBookmark=null
 if(coil)dissolveCoil()
 overview=false;resumeAlbum=false;albumActions()
 if(room!=='roll')goRoom('roll')
 else{if(!reuse)tiles();updateRoll(true)}
 const card=albumLanding;albumLanding=null
 showFilmFrame('grid')
 if(card?.local){stopFilmMotion();glide($('collection'))}
 else if(card)windFrames(card.frame,false,null,card.shell)
 if(id&&!sampleBuffer&&resetView){clearTimeout(rollRenderTimer);render()}
}
function albumHome(){
 if(coil)return closeCoil()
 if(isBack)return
 if(room!=='roll')goRoom('roll')
 if(overview){send({op:'rolls'});return}
 const starts=visibleFrames('grid'),shell=getBox(reelTravel||$('rollGlyph'));proofBatch++
 starts.transport=captureFilm('grid')
 endFlight();overview=true;albumActions();renderAlbumList()
 const card=loadedAlbum()?.card||$('albumList').querySelector('.albumCard')
 if(card){
  if(card.hidden||card.parentElement.hidden){$('albumFilter').value='';filterAlbums()}
  card.scrollIntoView({block:'nearest'})
  const lane=loadedAlbum()?.lane
  let returnTo=card.querySelector('.coverPrint')
  if(shelfMode==='lanes'&&lane){
   const index=sequence.findIndex(f=>f.id===id)
   if(index>=0){
    lane._visible=true;updateLane(lane._roll)
    const x=index*laneStep
    if(x<lane.scrollLeft||x+laneStep>lane.scrollLeft+lane.clientWidth){
     lane.scrollLeft=x-(lane.clientWidth-laneStep)/2;updateLane(lane._roll)
    }
    const target=lane.querySelector('[data-frame="'+index+'"]')
    if(target&&(!target.dataset.id||target.dataset.id===id))returnTo=target
   }
  }
  windFrames(returnTo.getBoundingClientRect(),true,starts,shell)
 }
 send({op:'rolls'})
}
function visibleFrames(area){
 const parent=$(area),bounds=parent.getBoundingClientRect(),items=[]
 const candidates=parent.querySelectorAll('.tile')
 // Inspect only the rows intersecting the viewport, even with thousands of frames.
 const count=candidates.length
 if(!count||!bounds.width)return items
 const vertical=area==='grid',first=candidates[0],x0=first.offsetLeft
 const cols=vertical&&count>1?Math.max(1,Math.floor((parent.clientWidth-16)/(first.offsetWidth+11))):1
 const pitch=vertical?first.offsetHeight+11:first.offsetWidth+9
 let index=parent._windowed?0:Math.max(0,Math.floor((vertical?parent.scrollTop:parent.scrollLeft)/pitch)-2)*cols
 if(index>0){
  let lo=0,hi=count
  while(lo<hi){const mid=(lo+hi)>>1;if(vertical?candidates[mid].getBoundingClientRect().bottom<bounds.top:candidates[mid].getBoundingClientRect().right<bounds.left)lo=mid+1;else hi=mid}
  index=lo
 }
 for(let i=index;i<count&&items.length<42;i++){
  const t=candidates[i],r=t.getBoundingClientRect()
  if(vertical?r.top>=bounds.bottom:r.left>=bounds.right)break
  if(vertical?r.bottom<=bounds.top:r.right<=bounds.left)continue
  const image=t.querySelector('img')
  items.push({key:t.dataset.key,node:t,r,src:image.getAttribute('src')})
 }
 return items
}
function stopFilmMotion(){
 endWinding()
 ++transportTicket;reelTravel?.remove();reelTravel=null
 for(const a of filmAnimations)a.cancel()
 filmAnimations=[]
 document.querySelectorAll('.flowCell').forEach(el=>el.remove())
}
function filmPlay(node,frames,options,remove=false){
 const a=node.animate(frames,{duration:475,easing:routeCurve,fill:'backwards',...options});a.playbackRate=1/motionFactor()
 filmAnimations.push(a)
 if(remove)a.onfinish=a.oncancel=()=>node.remove()
}
function cellJourney(cell,from,to,delay,rewind=false){
 const n=document.createElement('div')
 n.className='flowCell'
 if(cell.src){const im=new Image();im.src=cell.src;n.append(im)}
 Object.assign(n.style,{left:from.left+'px',top:from.top+'px',width:from.width+'px',height:from.height+'px'})
 document.body.append(n)
 const x=to.left-from.left+(to.width-from.width)/2,y=to.top-from.top+(to.height-from.height)/2
 const end='translate('+x+'px,'+y+'px) scale('+to.width/from.width+','+to.height/from.height+')'
 filmPlay(n,[{transform:'none',opacity:1},{transform:'translate('+x*.48+'px,'+(y*.48)+'px) scale('+(.5+.5*to.width/from.width)+','+(.5+.5*to.height/from.height)+')',offset:.48,opacity:1},{transform:end,opacity:rewind?0:.15}],{delay,duration:435},true)
}
function windFrames(card,rewind,starts,origin){
 if(reduced()||!card?.width)return
 stopFilmMotion()
 const dest=rewind?loadedAlbum()?.card?.querySelector('.albumSleeve'):$('rollGlyph')
 if(!rewind&&pendingCoil){
  pendingCoil.handoff=()=>{if(!overview&&room==='roll')windFrames(card,rewind,starts,origin)}
  return
 }
 if(shelfTransport(origin,dest,rewind?starts?.transport:captureFilm('grid'),rewind))return
 if(origin?.width&&dest)flyCassette(origin,dest,!rewind,true)
 const items=starts||visibleFrames('grid'),n=items.length
 items.forEach((f,i)=>{
  const delay=Math.min(210,(rewind?n-1-i:i)*21)
  const origin={left:card.left+card.width*.07,top:card.top+.13*card.height,width:.76*card.width,height:.74*card.height}
  if(rewind)cellJourney(f,f.r,origin,delay,true)
  else{
   cellJourney(f,origin,f.r,delay)
   filmPlay(f.node,[{opacity:0},{opacity:1}],{delay:delay+320,duration:150})
  }
 })
 windCassette(rewind?loadedAlbum()?.card:$('rollGlyph'),rewind?-1:1,rewind?170:0)
 if(rewind&&dest)filmPlay(dest,[{rotate:'-7deg',scale:'.95'},{rotate:'2deg'},{rotate:'0deg',scale:'1'}],{duration:540})
}
function moveStrip(next){
 if(reduced()||overview||!id||room===next)return
 if(room!=='roll'&&next!=='roll')return
 if(windFilmRoute(next))return
 const forward=room==='roll'
 const contact=forward?visibleFrames('grid'):null,gate=forward?getBox($('rollGlyph')):null
 const interrupted=reelTravel?getBox(reelTravel):null
 stopFilmMotion();spoolStart(next,interrupted)
 requestAnimationFrame(()=>{
  if(room!==next||overview)return
  const strip=$('strip')
  if(forward)showFilmFrame('strip',id,true)
  const cells=contact||visibleFrames('grid')
  windContactRows(cells,gate||getBox($('rollGlyph')),forward)
  if(forward)filmPlay(strip,[{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0% 0 0)'}],{duration:420,delay:480})
 })
}
function initAlbums(){
 initTransport();initShelf();initRollMotion();initFilmWindows()
 if(!reduced()&&window.requestIdleCallback)requestIdleCallback(()=>{ribbonSurface('transfer');ribbonSurface('focus')},{timeout:1900})
 for(const row of [$('strip'),$('grid')])row.addEventListener('scroll',()=>scheduleStripLooks(100),{passive:true})
 $('strip').addEventListener('wheel',e=>{
  if(Math.abs(e.deltaY)<=Math.abs(e.deltaX)||e.ctrlKey||$('strip').scrollWidth<=$('strip').clientWidth)return
  e.preventDefault();$('strip').scrollLeft+=e.deltaY*(e.deltaMode===1?22:1)
 },{passive:false})
}
