// Numeric stock IDs are independent of their order and visibility in the drawer.
// Each sleeve is drawn locally; no externally sourced package art or network fetches.
const sleeves=[
 ['原色','无胶片模拟','base','—','b0a99b','585754','RAW'],
 ['Fujifilm Pro 400H','Crystal Archive II','classic','400H','a6d9a8','19846b','PRO'],
 ['Kodak Ektar 100','Ultra Endura','classic','100','ed9678','8f2936','EKTAR'],
 ['Kodak Gold 200','Supra Endura','classic','200','ffc44d','bc4222','GOLD'],
 ['Kodak Portra 400','Portra Endura','classic','400','f0bb58','78234c','PORTRA'],
 ['Kodak Vision3 250D','2383','classic','250D','e4ad55','31617a','VISION3'],
 ['Kodak Vision3 500T','2383','classic','500T','f4aa43','922f30','VISION3'],
 ['春庭','柔暖人像','day','160','e8d3b8','bc717a','春庭'],
 ['青苔','森林绿调','day','100','a9c797','2f6755','青苔'],
 ['金砂','琥珀日光','day','200','f6b961','b34d33','金砂'],
 ['薄雾','低反差粉灰','day','320','d9cede','876593','薄雾'],
 ['晴川','高饱和反转','day','50','e77b64','763335','晴川'],
 ['岛屿','青蓝海岸','day','64','8fd2da','256287','岛屿'],
 ['蓝调时刻','冷影暖光','cine','500T','88b4c7','26455d','蓝调'],
 ['霓虹','紫影橙光','cine','800T','df9ca9','643765','霓虹'],
 ['暮城','低饱和青调','cine','250D','b0b593','42554a','暮城'],
 ['樱幕','柔和粉调','cine','125','eeb4b6','a75066','樱幕'],
 ['银盐','中性黑白','mono','400','d2d1ce','393d42','银盐'],
 ['暗房','红滤镜黑白','mono','1600','d9d4c8','732733','暗房'],
 ['旧信','暖棕银印','mono','100','dbbe92','785b40','旧信'],
 ['冷银','冷调银印','mono','800','a4b7c9','414f65','冷银']
]
const familyNames={all:'全部胶片',classic:'经典胶片',day:'日光',cine:'电影',mono:'黑白',custom:'已导入'}
const stockPairs=Object.fromEntries(sleeves.map((v,i)=>[i,v.slice(0,2)]))
let stockShelf=sleeves.map((v,i)=>i),stockMeta=Object.fromEntries(sleeves.entries()),hiddenStocks=new Set(stored('stocks.hidden',[])),stockFilter='all',filmScroll=0
function stockIds(){
 return stockShelf.filter(k=>k!==0&&(k>6||films[k-1]))
}
function currentFilm(){
 const look=currentStyle()
 return wholeScope()?(look?.filmGroup?look.params?.film||look.index:0):d.film||0
}
function currentFilmName(){
 const k=d.film||d.rollLook?.params?.film||0
 return stockPairs[k]||['胶片不可用','']
}
function activeStocks(){
 const all=stockIds().filter(k=>!hiddenStocks.has(k))
 if(stockFilter!=='all'&&!all.some(k=>stockMeta[k][2]===stockFilter))stockFilter='all'
 return [0,...all.filter(k=>stockFilter==='all'||stockMeta[k][2]===stockFilter)]
}
function strengthFor(k){return stockMeta[k]?.[2]==='mono'||k>=10000000000?100:75}
function sleeve(k){
 const [,,group,no,base,band,word]=stockMeta[k]||sleeves[0]
 if(!k)return '<i class=plainStock aria-hidden=true>'+ic('aperture')+'</i>'
 return '<i class="canister '+group+'" style="--label:#'+base+';--stripe:#'+band+'" aria-hidden=true><i class=capEnd></i><i class=wrapper><b>'+esc(word)+'</b><i class=mark></i><strong>'+esc(no)+'</strong><i class=barcode></i></i></i>'
}
function stockChoices(recipes,sel){
 const families=Object.entries(familyNames).filter(([f])=>f==='all'||stockIds().some(k=>!hiddenStocks.has(k)&&stockMeta[k][2]===f))
 return '<div class=stockBar><select aria-label="胶片分类" onchange="stockFilter=this.value;filmScroll=0;$(&quot;filmRack&quot;).scrollTop=0;showPanel()">'+families.map(([f,v])=>'<option value="'+f+'" '+(f===stockFilter?'selected':'')+'>'+v+'</option>').join('')+'</select><button title="管理胶片" aria-label="管理胶片" onclick="openPreferences(&quot;film&quot;)">'+ic('settings')+'</button></div>'+
 '<div id=filmRack>'+recipes.map(([name,params,k],i)=>{
  const checked=k===sel
  return '<button class="stockCard'+(checked?' on':'')+'" data-film="'+k+'" title="'+esc(name+(k?' · '+stockPairs[k][1]:''))+'" aria-pressed="'+checked+'" onclick="chooseLook('+i+')"><div class=stockFrame><div class=negative><img class=pendingLook decoding=async id="look'+i+'" alt=""></div>'+sleeve(k)+'</div><span class=cut '+(k>=10000000000?'translate=no':'')+'>'+esc(name)+'</span></button>'
 }).join('')+'</div>'
}
function stockMode(on){
 if(stockGroup===on)return
 stockGroup=on;storeLocal('stockTab',on);showPanel()
 $('inspector').scrollTop=0;glide($('filmRack')||document.querySelector('.styleChoices'))
}
function filmFromSettings(){
 storeLocal('stocks.hidden',[...hiddenStocks])
 if(panel===1&&id)showPanel()
}
function renderStockSettings(){
 const box=$('stockSettings'),ids=stockIds()
 const enabled=ids.filter(k=>!hiddenStocks.has(k)).length
 txt('stockCount',enabled+' / '+ids.length)
 box.replaceChildren()
 for(const [key,name] of Object.entries(familyNames)){
  const group=ids.filter(k=>stockMeta[k][2]===key)
  if(!group.length)continue
  const heading=el('h4',name)
  box.append(heading)
  const body=el('div','');body.className='paramGroup'
  for(const k of group){
   const [label,tag]=stockMeta[k]
   const row=el('label',sleeve(k)+'<span '+(key==='custom'?'translate=no':'')+'><b class=cut>'+esc(label)+'</b><small>'+esc(tag)+'</small></span><input type=checkbox '+(!hiddenStocks.has(k)?'checked':'')+'>')
   row.title=label
   row.lastElementChild.onchange=e=>{
    if(e.target.checked)hiddenStocks.delete(k);else hiddenStocks.add(k)
    txt('stockCount',ids.filter(i=>!hiddenStocks.has(i)).length+' / '+ids.length)
    filmFromSettings()
   }
   body.append(row)
  }
  box.append(body)
 }
}
function resetStocks(){hiddenStocks.clear();stockFilter='all';if($('filmRack'))$('filmRack').scrollTop=0;renderStockSettings();filmFromSettings()}
function acceptStocks(v){
 stockShelf=sleeves.map((v,i)=>i)
 for(const {id:k,name} of v.customStocks){
  stockMeta[k]=[name,'sRGB · 3D LUT','custom','3D','c6bbaa','53557a','LUT']
  stockPairs[k]=[name,'sRGB · 3D LUT'];stockShelf.push(k)
 }
 if(v.stockAdded){
  for(const k of v.stockAdded)hiddenStocks.delete(k)
  if(v.stockAdded.length){stockFilter='custom';filmScroll=0;if($('filmRack'))$('filmRack').scrollTop=0}
  txt('stockFeedback',(v.stockAdded.length?'已导入 '+v.stockAdded.length+' 款':'')+(v.stockFailed?'　'+v.stockFailed+' 款无法读取，请选择标准 sRGB 3D LUT（2–65 阶）':''))
  filmFromSettings()
 }
 renderStockSettings()
}

let coverTicket=0
function dressRoll(r){
 const key=reelKey(r)
 const node=attachCassette(r.card.querySelector('.rollCase'),key,'albumSleeve')
 node.title=stockMeta[+key]?.[0]||''
}
function refreshCover(r,key){
 const target=r.card.querySelector('.coverPrint img')
 const ribbon=r.railButton?.querySelector('img')
 const version=JSON.stringify([key,r.stockLook])
 if(r._version!==version){
  r._version=version;r._coverRequest=++coverTicket;r._coverUrl=''
  if(r.stockLook&&key)send({op:'coverGrade',id:key,token:r._coverRequest,path:r.path})
 }
 if(!key)return
 const url='/'+(r._coverUrl||key+'-hd.jpg')
 if(target.getAttribute('src')!==url)target.src=url
 if(ribbon&&ribbon.getAttribute('src')!==url)ribbon.src=url
}
function receiveCover(v){
 const r=rollList.find(x=>x.path===v.coverGraded)
 if(!r?.card||r._coverRequest!==v.token)return
 r._coverUrl=v.url;refreshCover(r,v.key)
}
