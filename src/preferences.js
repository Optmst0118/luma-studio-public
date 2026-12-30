// Durable UI state. Never reuse a previous batch selection or output name.
function stored(key,fallback=null){
 try{return JSON.parse(localStorage.getItem('luma.'+key))??fallback}catch{return fallback}
}
let storageWarning=false
function storeLocal(key,value){
 try{
  if(value==null)localStorage.removeItem('luma.'+key)
  else localStorage.setItem('luma.'+key,JSON.stringify(value))
 }catch{if(!storageWarning){storageWarning=true;toast('偏好存储空间不足，请应用照片调整')}}
}
const prefs=stored('desk.v2',{}),paperState=prefs.paper||[{},{}]
const paperFields=['edge','resolution','direction','coverageMode','perPage','printAdvanced']
const proFields=['fmt','limit','quality'],deskFields=['mountPaper','keepExif','keepGPS','startupView','density','advanceRating','wrapFrames','gpuPreview','motionSpeed','provider','cloudLimit','hdrDisplay','order','pairRaw','fanCount','tileSize','naming','capture','stampDate','hand','inkTone','language','previewQuality','showSides','reduceMotion']
const captionFields=['inscription','place']
let prefTimer,resizeTimer,deskReady=false
function readControls(ids){
 return Object.fromEntries(ids.map(k=>{const b=$(k);return [k,b.type==='checkbox'?b.checked:b.tagName==='DETAILS'?b.open:b.value]}))
}
function putControls(values){
 for(const [key,value] of Object.entries(values||{})){
  const b=$(key);if(!b)continue
  if(b.type==='checkbox')b.checked=!!value
  else if(b.tagName==='DETAILS')b.open=!!value
  else if(b.tagName!=='SELECT'||[...b.options].some(o=>o.value===String(value)))b.value=value
 }
}
function rememberSheet(){
 const slot=paperState[+contactMode],p=+$('paper').value
 slot.selected=p;slot.values=readControls(paperFields)
 ;(slot.stocks??={})[p]=slot.values
 deferPreferences()
}
function restoreSheet(p){
 const slot=paperState[+contactMode]
 const chosen=p??(stockOrder().includes(slot.selected)?slot.selected:(contactMode?4:0))
 $('paper').value=chosen
 $('edge').max=30
 const saved=slot.stocks?.[chosen]
 putControls({edge:3,resolution:300,direction:'auto',perPage:6,printAdvanced:false,...slot.values,
  coverageMode:catalog[chosen].window?'fill':'fit',...saved})
}
function syncMode(){
 $('singleMode').classList.toggle('on',!contactMode);$('sheetMode').classList.toggle('on',contactMode)
 $('sheetOptions').hidden=!contactMode;reelSource=null
 $('labFilm').nextElementSibling.hidden=contactMode
}
function rememberGrade(){
 if(gradeIndex===3&&!isBack)prefs.pro=readControls(proFields)
}
function savePreferences(){
 if(!deskReady||isBack)return
 clearTimeout(prefTimer)
 rememberGrade()
 Object.assign(prefs,{paper:paperState,contactMode,grade:gradeIndex,controls:readControls(deskFields),opened:[...opened],panel,
 compact:$('gridview').classList.contains('compact')})
 flushNote();flushPosition()
 storeLocal('desk.v2',prefs)
}
function deferPreferences(){
 if(!deskReady)return
 clearTimeout(prefTimer);prefTimer=setTimeout(savePreferences,200)
}
let noteEdited=false,noteRoll='',notePhoto=''
function flushNote(){
 if(!noteEdited||!notePhoto||isBack)return
 const note=readControls(captionFields)
 storeLocal('note.'+notePhoto,{...note,individual:true})
 if(noteRoll)storeLocal('rollNote.'+noteRoll,note)
 noteEdited=false
}
function loadNote(target){
 if(notePhoto===target)return
 flushNote();notePhoto=target
 noteRoll=frameFolder(recordsById.get(target))
 const common=noteRoll&&stored('rollNote.'+noteRoll)
 const single=stored('note.'+target)
 const choice=single&&(single.individual||single.place||single.inscription)?single:common
 putControls({place:choice?.place||'',inscription:choice?.inscription||''})
}
function rememberDraft(f){
 if(!f||isBack)return
 clearTimeout(f.draftTimer)
 f.draftTimer=setTimeout(()=>writeDraft(f),320)
}
function writeDraft(f){
 clearTimeout(f.draftTimer)
 if(!isBack)storeLocal('draft.'+f.id,changed(f)?{base:f.applied,d:f.d}:null)
}
function fileRecord(f,drafts=null){
 const draft=!isBack&&(!drafts||drafts.has(f.id))&&stored('draft.'+f.id)
 const initial=isNegative(f)&&!isBack&&f.d.hdr==null&&Object.keys(f.d).every(k=>k==='rating'||k==='rollLook')?{...f.d,hdr:true,compress:0,fill:0}:f.d
 const restore=draft&&[initial,f.d,importFinish(initial)].some(v=>JSON.stringify(v)===JSON.stringify(draft.base))
 return {...f,applied:copy(importFinish(initial)),d:importFinish(restore?draft.d:initial),undo:[],redo:[]}
}
function previewLimit(){
 const q=$('previewQuality').value
 if(q==='max')return 4608
 if(q==='light')return 2200
 const demand=Math.max(innerWidth-365,innerHeight-115)*devicePixelRatio*1.25
 return Math.min(4096,Math.max(3072,Math.ceil(demand/256)*256))
}
function pageLimit(){
 const area=document.querySelector('.proofArea')
 return Math.min(previewLimit(),Math.max(1800,Math.ceil(Math.max(area.clientWidth,area.clientHeight)*devicePixelRatio*1.25)))
}
function restorePreferences(){
 if(prefs.pro)delete prefs.pro.keepExif
 putControls(prefs.controls)
 hdrWanted=$('hdrDisplay').checked
 panel=Number.isInteger(prefs.panel)&&tools[prefs.panel]?prefs.panel:0
 if(prefs.opened)opened=new Set(prefs.opened)
 document.documentElement.style.setProperty('--thumb',$('tileSize').value+'px')
 $('gridview').classList.toggle('compact',!!prefs.compact)
 contactMode=!!prefs.contactMode;restoreSheet();syncMode()
 gradeIndex=Number.isInteger(prefs.grade)&&prefs.grade>=0&&prefs.grade<=3?prefs.grade:0
 if(prefs.pro)putControls(prefs.pro)
 $('previewQuality').onchange=()=>{
  send({op:'vaultBuild',limit:previewLimit()})
  if(!id)return
  delete active()._safeSize
  if(room==='print'||printMode)refreshProof=true
  render()
 }
 $('showSides').onchange=()=>{
  endFlight();albumActions()
  if(sheetVisible())layoutPage()
  else if(id&&!overview)fit()
  queueWings()
 }
 $('reduceMotion').onchange=()=>{document.body.classList.toggle('still',$('reduceMotion').checked);if(reduced()){endFlight();stopFilmMotion()}}
 document.body.classList.toggle('still',$('reduceMotion').checked)
 initWorkspace();setupLanguage()
 for(const key of captionFields)$(key).addEventListener('input',()=>{noteEdited=true})
 for(const type of ['input','change','click','toggle'])document.addEventListener(type,deferPreferences,true)
 addEventListener('pagehide',savePreferences)
 deskReady=true
}
document.addEventListener('contextmenu',e=>e.preventDefault(),true)
document.addEventListener('keydown',e=>{
 if(e.key==='F5'||e.key==='F12'||(e.ctrlKey&&['r','u','+','=','-','0','f','l'].includes(e.key.toLowerCase()))||
    (e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)))e.preventDefault()
},true)
document.addEventListener('dragstart',e=>{if(e.target.closest('img,canvas'))e.preventDefault()})
