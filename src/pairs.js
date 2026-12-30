// An exposure has one visible frame, two independent edit records and two archive sources.
let sequence=[],mateById=new Map(),pairPrefById=new Map(stored('jpgSources',[]).map(k=>[k,'jpg']))
const rawTypes=new Set('arw dng nef cr2 cr3 raf orf rw2 pef srw nrw crw srf sr2 rwl 3fr fff iiq mos mrw kdc dcr mef x3f erf'.split(' '))
const isNegative=f=>rawTypes.has(f?.name?.split('.').pop().toLowerCase())
function sourcePairs(items,merge=$('pairRaw').checked){
 const pairs=new Map(),slots=new Map()
 if(merge&&!isBack)for(const item of items){
  const pos=item.name.lastIndexOf('.'),ext=item.name.slice(pos+1).toLowerCase()
  if(pos<=0||!rawTypes.has(ext)&&!['jpg','jpeg','jpe','jfif'].includes(ext))continue
  const key=frameFolder(item)+'\\'+item.name.slice(0,pos).toLowerCase()
  let slot=slots.get(key)
  if(!slot)slots.set(key,slot={})
  const type=rawTypes.has(ext)?'raw':'jpg'
  if(slot[type])slot.ambiguous=true
  slot[type]=item
 }
 for(const slot of slots.values()){
  if(slot.ambiguous||!slot.raw||!slot.jpg)continue
  slot.main=pairPrefById.get(slot.raw.id)==='jpg'?slot.jpg:slot.raw
  pairs.set(slot.raw.id,slot);pairs.set(slot.jpg.id,slot)
 }
 return pairs
}
function pickedExposures(rows){
 const pairs=sourcePairs(rows)
 return rows.filter(f=>!pairs.has(f.id)||pairs.get(f.id).main===f)
}
function framePairs(){
 const pairs=sourcePairs(files)
 for(const [key,slot] of pairs){
  if(key!==slot.raw.id)continue
  if(checked.has(slot.raw.id)||checked.has(slot.jpg.id)){
   checked.delete(slot.raw.id);checked.delete(slot.jpg.id);checked.add(slot.main.id)
  }
 }
 mateById=pairs
 if(!pairs.size){sequence=files;return}
 sequence=[]
 for(const item of files){
  const slot=pairs.get(item.id)
  if(!slot)sequence.push(item)
  else if(!slot.added){slot.added=true;sequence.push(slot.main)}
 }
}
function mainFrame(f){return mateById.get(f?.id)?.main||f}
function originalsFor(rows){
 if(!mateById.size)return rows
 const sources=new Set()
 for(const f of rows){
  const slot=mateById.get(f.id)
  if(slot){sources.add(slot.raw);sources.add(slot.jpg)}else sources.add(f)
 }
 return [...sources]
}
function pairBadge(node,f){
 const pair=mateById.get(f.id)
 let badge=node.querySelector('.pairBadge')
 if(!pair){badge?.remove();return}
 if(!badge){
  badge=el('i','RAW + JPG');badge.className='pairBadge';badge.setAttribute('translate','no');node.append(badge)
 }
 badge.title=pair.raw.name+' · '+pair.jpg.name
}
function pairChoice(f){
 const slot=mateById.get(f?.id),control=$('whichSource')
 control.hidden=!slot
 if(!slot)return
 for(const button of control.children){
  const item=slot[button.dataset.variant]
  button.title=item.name;button.setAttribute('aria-pressed',String(item===f))
 }
}
function editorPair(){
 if($('pairRaw').checked)return mateById.get(id)
 return sourcePairs(files,true).get(id)
}
function pickVariant(variant){
 const slot=editorPair()
 if(!slot||slot[variant]===active()||busy||scanning||styleSaving)return
 if(styleDraft)return leaveStyle(()=>pickVariant(variant))
 endFlight();flush()
 pairPrefById.delete(slot.raw.id)
 if(variant==='jpg')pairPrefById.set(slot.raw.id,variant)
 storeLocal('jpgSources',[...pairPrefById.keys()].slice(-1024))
 const next=slot[variant]
 tiles();openFile(next);showFilmFrame(room==='roll'?'grid':'strip')
}
function setPairMode(merge){
 $('pairRaw').checked=$('pairPref').checked=merge
 const current=active()
 if(current&&!isBack){
  endFlight();flush()
  if(!merge)for(const slot of new Set(mateById.values())){
   if(checked.has(slot.main.id)){checked.add(slot.raw.id);checked.add(slot.jpg.id)}
  }
  tiles()
  const next=mainFrame(current)
  if(next!==current)pageSelect(next)
  albumActions();updateRoll();showFilmFrame(room==='roll'?'grid':'strip')
 }
 deferPreferences()
 if(!isBack)send({op:'rolls'})
}
function initPairs(){
 $('pairPref').checked=$('pairRaw').checked
 for(const k of ['pairRaw','pairPref'])$(k).onchange=e=>setPairMode(e.target.checked)
 for(const button of $('whichSource').children)button.onclick=()=>pickVariant(button.dataset.variant)
}

