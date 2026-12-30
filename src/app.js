const $=s=>document.getElementById(s), txt=(i,t)=>$(i).textContent=t, send=o=>window.ipc.postMessage(JSON.stringify(o.d?.printFX&&['preview','material','colorPass'].includes(o.op)?{...o,d:withoutFinish(o.d)}:(o.op==='rolls'||o.op==='rollTransfer')?{...o,pairs:$('pairRaw').checked}:o)), esc=t=>String(t??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'), ic=n=>icons[n]||'', copy=o=>JSON.parse(JSON.stringify(o))
const tools=[['基础','sliders-horizontal'],['风格','palette'],['AI','sparkles'],['构图','crop'],['流程','list-checks'],['HDR/RAW','sun'],['蒙版','blend'],['曲线','spline'],['调色板','palette']]
const models=[
 ['真实降噪','Restormer','1×','暗部色斑、颗粒。较高强度会抹平细密树叶。'],
 ['运动去模糊','Restormer','1×','尝试收紧手抖造成的拖影。留意边缘重影。'],
 ['失焦修复','Restormer','1×','轻微跑焦和柔软边缘。不能恢复被遮挡的细节。'],
 ['纹理增强','Real-ESRGAN','2×','强化树木、建筑和岩石。手机照片建议从 35% 开始。'],
 ['高倍放大','HAT-L','4×','适合干净的小图。高反差边缘可能出现格纹。'],
 ['生成式重建','ScaleResfusion 4B','生成','会生成新的纹理。先看真实局部，冷启动可能超过一分钟。']]
const groups=[['光线',[['ev','曝光',-3,3,.05],['contrast','对比度'],['high','高光'],['shadow','阴影'],['mid','中间调'],['white','白色色阶'],['black','黑色色阶']]],['色彩',[['warm','色温'],['tint','色调'],['vib','自然饱和'],['sat','饱和度']]],['质感',[['clarity','清晰度'],['noise','平滑',0],['haze','去雾']]],['颜色混合器',[]]]
groups[2][1].splice(1,0,['texture','纹理'],['chromaNoise','色彩降噪',0])
groups.push(['三向色彩分级',[['shHue','暗部色相',0,360,1,215],['shChroma','暗部浓度',0],['mdHue','中调色相',0,360,1,35],['mdChroma','中调浓度',0],['hiHue','高光色相',0,360,1,48],['hiChroma','高光浓度',0],['colorBalance','分区平衡']]])
groups.push(['锐化细节',[['sharp','锐化',0],['sharpRadius','锐化半径',.3,3,.01,.96],['sharpMask','边缘遮蔽',0]]])
const presets=[['原色',{}],['自然相机',{contrast:9,high:-24,shadow:14,sharp:10,vib:9,warm:3,haze:5}],['柔和负片',{film:4,amount:43,contrast:6,high:-18,shadow:12}],['海岸',{film:1,amount:27,warm:-4,blue:14,green:-12,haze:9,high:-23}],['日落',{warm:21,orange:12,shadow:12,black:-10,high:-18,film:3,amount:29}],['银盐黑白',{sat:-100,contrast:25,black:-15,high:-20}]]
let files=[],id='',d={},checked=new Set(),films=[],panel=0,clip=null,busy=false,job='',stage='',dest='',ticket=0,seq=0,aiMode=false,split=false,isBack=false,drag,skip=false,resetView=true,latest,saveTimer,qualityTimer,tipTimer,edits={},patchKey='',queued=null,cacheState='',count=0,failed=0
let w=1,h=1,z=1,dx=0,dy=0,divider=.5,peek=false,editStart,frame,renderPending=false
const active=()=>recordsById.get(id)||files.find(f=>f.id===id), current=()=>({id,d:copy(d)}), img=$('photo'),canvas=$('stage')
const el=(n,s)=>{let a=document.createElement(n);a.innerHTML=s;return a}
document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',ic(b.dataset.icon)))
function toast(t){clearTimeout(tipTimer);txt('toast',t);tipTimer=setTimeout(()=>txt('toast',''),4200)}
let completed=[]
function reopenLast(){if(busy||!completed.length)return;$('log').close();send({op:'returned',paths:completed})}
function record(t){$('results').prepend(el('div',esc(t)))}
function pick(op){if(op==='files'&&room==='roll')return resolveChanges(()=>send({op:'files',loose:true}));let go=()=>send({op,...current()});if(op==='folder')resolveChanges(go);else go()}
function library(v){
 if(styleSaving)return toast('正在保存')
 if(v&&styleDraft)return leaveStyle(()=>library(v))
 if(!v&&overview) {if(!id)return;overview=false;albumActions()}
 if(v&&(aiMode||overlay!==-1)){aiMode=false;overlay=-1;render()}
 if(v&&room!=='roll'&&returnToCoil())return
 goRoom(v?'roll':'edit')
}
function visible(){
 const query=$('search').value.trim().toLowerCase()
 let rows=sequence.filter(f=>[f,mateById.get(f.id)?.jpg,mateById.get(f.id)?.raw].some(item=>item&&item.name.toLowerCase().includes(query))&&(f.d.rating||0)>=+$('rating').value)
 if($('order').value==='name')rows.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))
 if($('order').value==='rating')rows.sort((a,b)=>(b.d.rating||0)-(a.d.rating||0))
 return rows
}
function checkAll(){for(const f of (room==='roll'?gridRows:sequence))checked.add(f.id);syncChecks()}
function tile(f,i,g){
 let b=el('button','<img decoding=async loading="lazy" data-img="'+f.id+'" '+(f.thumb?'src="/'+f.id+'-hd.jpg"':'')+'><span>'+(i+1)+'</span><em hidden></em><input title="选入批次" type=checkbox '+(checked.has(f.id)?'checked':'')+'>'+(g?'<label class=cut>'+esc(f.name)+'</label>':''))
 if(f.d.rating){let e=b.querySelector('em');e.hidden=false;e.textContent=f.d.rating+'★'}
 b.dataset.key=f.id;b.className='tile'+(f.locked?' guarded':'')+(id===f.id?' sel':'')+(changed(f)?' dirty':'');b.title=g?f.name+'  ·  '+($('language').value==='en'?'Drag to a roll to append':'拖到左侧胶卷以追加'):f.name
 pairBadge(b,f)
 b.onclick=e=>{
  if(room==='output'&&(e.target.tagName==='INPUT'||e.ctrlKey||e.shiftKey))return
  const item=b._record||f
  if(e.target.tagName==='INPUT'||e.ctrlKey){
   markCut(item.id,!checked.has(item.id));syncChecks(true,true);return
  }
  if(e.shiftKey){
   const rows=g?gridRows:sequence,a=Math.max(0,rows.indexOf(active())),j=rows.indexOf(item)
   for(let i=Math.min(a,j);i<=Math.max(a,j);i++)checked.add(rows[i].id)
   syncChecks();return
  }
  pageSelect(item)
 }
 b.ondblclick=()=>{if(g)library(false)};return b
}
function syncChecks(selectionChanged=true,alreadyPainted=false){
 if(!selectionChanged)updateRoll()
 else if(room==='roll'&&!overview){
  syncImport();updateCutActions()
 }
 if(selectionChanged){
  if(room==='print'&&pageSource&&printSource===id)layoutPage()
  if(!alreadyPainted)for(const [key,nodes] of sampleNodes)for(const b of Object.values(nodes))b.querySelector('input').checked=checked.has(key)
  cutCounter()
 }
 txt('position',checked.size?'已选 '+checked.size:(sequence.indexOf(active())+1)+' / '+sequence.length)
}
function syncStrip(container,rows,large){
 if(windowFilm(container,rows))return
 // Reuse decoded thumbnails and keep scroll position across navigation.
 const existing=new Map(Array.from(container.children,node=>[node.dataset.key,node]))
 let cursor=container.firstElementChild
 for(let i=0;i<rows.length;i++){
  const f=rows[i],el=existing.get(f.id)||tile(f,i,large)
  trackTile(f,el,large);pairBadge(el,f)
  if(el!==cursor)container.insertBefore(el,cursor)
  if(el._frame!==i){el.querySelector('span').textContent=i+1;el._frame=i}
  if(el._record!==f){
   el._record=f;el.classList.toggle('guarded',!!f.locked)
   const star=el.querySelector('em')
   star.hidden=!f.d.rating;star.textContent=f.d.rating?f.d.rating+'★':''
   el.classList.toggle('dirty',changed(f))
  }
  el.classList.toggle('sel',id===f.id)
  cursor=el.nextElementSibling
 }
 while(cursor){const n=cursor;cursor=cursor.nextElementSibling;n.remove()}
}
function tiles(){
 recordsById.clear();sampleNodes.clear();for(const f of files)recordsById.set(f.id,f)
 framePairs()
 const vs=gridRows=visible()
 $('gridEmpty').hidden=vs.length>0
 syncStrip($('strip'),sequence,false)
 if(!$('gridview').hidden)syncStrip($('grid'),vs,true)
 syncChecks();scheduleStripLooks()
}
function badge(f){document.querySelectorAll('[data-key="'+f.id+'"] em').forEach(e=>{e.hidden=!f.d.rating;e.textContent=f.d.rating+'★'})}
function openFile(f){if(padGesture)endPad();if(probeDrag)finishProbe();clearProbe();matteRequest=null;closePhotoMenu();$('labButton').classList.remove('waiting');labPhoto=null;if(!f||painting||shapeDrag||curveDrag||hDrag)return;switchPhoto(f);clearArrival();freeCrop();releaseSurfaces();$('readout').hidden=true;pickRegion=false;refine=pickingColor=false;sampleBuffer=null;retireMappings();frameStats=null;inspectExposure=0;overlay=-1;maskIndex=0;clearTimeout(qualityTimer);cancelAnimationFrame(pendingFast);pendingFast=null;
 flush();if(!id&&f.d.hdr&&!isNegative(f)&&prefs.panel==null)panel=5;whole=false;id=f.id;d=f.d;aiMode=false;split=false;resetView=true;queued=null
 $('empty').hidden=true;$('photo').hidden=true;txt('name',f.name);$('name').title=f.file;$('loading').hidden=false;$('loading').style.backgroundImage=f.thumb?'url("/'+f.id+'-hd.jpg")':'none'
 txt('dims',f.w?f.w+' × '+f.h:'正在解码');txt('meta',f.meta||'');$('exportBtn').disabled=false
 document.querySelectorAll('.tile.sel').forEach(b=>b.classList.remove('sel'));document.querySelectorAll('.tile[data-key="'+id+'"]').forEach(b=>b.classList.add('sel'));showFilmFrame('strip')
 syncChecks(false);if(files.length>144)requestFilmThumbs()
 if(room==='edit'){showPanel();updateArrival(f)}
 else{panelStale=true;actions()}
 stageChange();stars();clearTimeout(rollRenderTimer)
 if(vaultState)$('vaultBuild').disabled=!vaultState.enabled
 if(room==='edit')warmSurfaces()
 if(room==='output')$('outputFinish').hidden=true
 if(overview&&room==='roll')return
 if(room==='roll'){updateRoll();rollRenderTimer=setTimeout(()=>render(),85)}else render()
}
function step(i){stepInOrder(i)}
function stars(){$('stars').innerHTML=[1,2,3,4,5].map(x=>'<button class="'+(x<=d.rating?'gold':'')+'" onclick="rate('+x+')" title="'+x+' 星">'+ic('star')+'</button>').join('')}
function rate(i){if(!id)return;commit('星级');actions();d.rating=d.rating===i?0:i;save();stars();badge(active());if(room==='roll')tiles();if($('advanceRating').checked&&room==='roll'&&id)stepInOrder(1)}
function save(){stageChange()}
function flush(){if(active()?.draftTimer)writeDraft(active())}
function commit(label,old=copy(d)){if(!id)return;let f=active();f.undo.push({label,d:old});if(f.undo.length>80)f.undo.shift();f.redo=[];actions()}
function actions(){statusUndo();$('undo').disabled=!active()?.undo.length;$('redo').disabled=!active()?.redo.length;syncLock()}
function update(label,changes,replace=false){if(!id||refuseEdit())return;if(replace){delete changes.rollLook;if(d.rollLook)changes.rollLook=d.rollLook}commit(label);d=replace?changes:{...d,...changes};save();showPanel();stars();if(panel===1||panel===6)scheduleQuick(105);else render()}
function historyMove(forward){if(styleSaving||refuseEdit())return;if(styleDraft)return discardStyle();if(!forward&&panel===1&&wholeScope()&&styleLast?.folder===frameFolder(active()))return undoRollLook();if(room==='print'||room==='output')library(false);let f=active();if(!f)return;let a=forward?f.redo:f.undo,b=forward?f.undo:f.redo;if(!a.length)return
 let r=a.pop();toast((forward?"重做 · ":"已撤回 · ")+r.label);b.push({label:r.label,d:copy(d)});d=r.d;refine=pickingColor=false;overlay=-1;aiMode=false;resetView=true;save();stars();badge(f);showPanel();render()}
function restoreAt(n){for(let i=0;i<n;i++)historyMove(false)}
function resetAll(){refine=pickingColor=false;overlay=-1;aiMode=false;split=false;resetView=true;update('重置全部',{rating:d.rating||0,...(active().linearRaw?{hdr:true,fill:0,compress:0}:{})},true)}
function settings(){let {rating,px,py,masks,rollLook,...rest}=d;return copy(rest)}
function copyEdits(){if(id){clip=settings();toast('已复制全局调整 · 不含局部蒙版')}}function pasteEdits(){if(refuseEdit())return;if(!clip)return toast('请先复制调整');aiMode=false;resetView=true;update('粘贴调整',{masks:d.masks||[],...copy(clip),rating:d.rating||0},true)}
function syncEdits(){
 let rows=files.filter(f=>checked.has(f.id)&&f.id!==id&&!f.locked&&f.id!==lockPending)
 if(!rows.length)return toast('请选择其他未锁定的照片')
 for(let f of rows){f.undo.push({label:'同步调整',d:f.d});f.redo=[];f.d={...(f.d.rollLook?{rollLook:f.d.rollLook}:{}),masks:f.d.masks||[],...settings(),rating:f.d.rating||0}}
 applySet(rows)
}
function slider([key,label,min=-100,max=100,step=1,def=0],obj=d){
 let val=(typeof obj==="object"?obj:d)[key]??def;return '<div class="slider" data-s="'+key+'" data-def="'+def+'" title="双击重置"><label>'+label+'</label><input aria-label="'+label+'" type=range min="'+min+'" max="'+max+'" step="'+step+'" value="'+val+'"><input aria-label="'+label+' 数值" type=number min="'+min+'" max="'+max+'" step="'+step+'" value="'+val+'"></div>'}
function bind(){$('inspector').querySelectorAll('.slider').forEach(b=>{
 let [r,n]=b.querySelectorAll('input'),key=b.dataset.s
 trackRange(r,n,key)
 const initial=(b.dataset.local?d.masks[maskIndex]:d)[key]
 if(initial!=null)n.value=r.value=String(initial)
 function paint(){let f=x=>(x-r.min)*100/(r.max-r.min),a=f(+r.value),z=f(Math.max(0,+r.min));r.style.setProperty('--a',Math.min(a,z)+'%');r.style.setProperty('--b',Math.max(a,z)+'%');b.classList.toggle('changed',+r.value!==+b.dataset.def)}
 b.repaint=paint;paint()
 let reset=el('button',ic('rotate-ccw'));reset.type='button';reset.className='resetOne'
 reset.title='恢复默认 · '+b.querySelector('label').textContent+' '+b.dataset.def
 reset.setAttribute('aria-label',reset.title);reset.onclick=()=>b.ondblclick();b.appendChild(reset)
 let start;let begin=()=>{start??=copy(d)}
 let finish=()=>{if(!start)return;if(JSON.stringify(start)===JSON.stringify(d)){start=null;save();if(cropIntent)stopCrop();if(seq!==ticket||pendingFast||lastFast)render();return}if(start){commit(b.querySelector('label').textContent+'  '+((b.dataset.local?start.masks[maskIndex]:start)[key]??b.dataset.def)+' → '+r.value,start);save();cancelAnimationFrame(pendingFast);pendingFast=null;clearTimeout(qualityTimer);render();if(panel===1)requestSamples(styleRecipes())}start=null}
 r.oninput=()=>{begin();if(key==='boost'){overlay=-2;document.querySelector('#coverage')?.classList.remove('on');$('gainView')?.classList.add('on');$('sdrView')?.classList.remove('on')}if(b.dataset.local&&['ev','sat','warm','mid','high','shadow','sharp','clarity','noise','skinLow','skinHigh'].includes(key)&&overlay!==-1){overlay=-1;$('sdrView')?.classList.add('on');$('gainView')?.classList.remove('on');document.querySelector('#coverage')?.classList.remove('on')}(b.dataset.local?d.masks[maskIndex]:d)[key]=+r.value;n.value=r.value;paint();txt('stepInfo',b.querySelector('label').textContent+'  '+((b.dataset.local?start.masks[maskIndex]:start)[key]??b.dataset.def)+' → '+r.value);stageThrottled();if(!(['crop','cx','cy'].includes(key)&&liveCrop()))scheduleQuick();if(key==='mix')updateAI()}
 r.onchange=finish;n.onchange=()=>{r.value=n.value;r.oninput();finish()};b.ondblclick=()=>{r.value=b.dataset.def;r.oninput();finish()}
})}
let opened=new Set([0,1,2])
let panelStale=false
function showPanel(){
 if(panel===3)prepareCrop()
 else if(cropAsset||cropIntent)freeCrop()
 panelStale=false;categoriesUI();queueMasks()
 let a=$('inspector');let sc=a.scrollTop;if($('filmRack'))filmScroll=$('filmRack').scrollTop;a.innerHTML='';actions();if(!id)return
 if(panel===0){a.innerHTML=groups.map(([t,c],i)=>'<details '+(opened.has(i)?'open':'')+'><summary>'+t+'</summary>'+(i===3?mixerPanel():c.map(slider).join(''))+'</details>').join('');a.querySelectorAll('details').forEach((b,i)=>b.ontoggle=()=>b.open?opened.add(i):opened.delete(i))}
 if(panel===1)stylePanel(a,'<div class=rule></div>'+filmCard()+'<div class=rule></div><div class=row><b>参考色彩</b><button class=sub onclick="pick(&quot;reference&quot;)">'+ic('pipette')+'选参考图</button></div>'+(d.stats?'<small>'+esc(d.ref)+'</small>'+slider(['match','迁移强度',0,100,1,50]):'<small>匹配参考照片的色调与对比度。</small>'))
 if(panel===2)aiPanel(a)
 if(panel===3)a.innerHTML=cropPanel()
 if(panel===4){let u=active().undo;processPanel(a,'<div class=panel><div class=row><b>本次编辑</b><small>'+u.length+' 步</small></div>'+u.slice().reverse().map((x,i)=>'<button class=item onclick="restoreAt('+(i+1)+')">'+ic('undo-2')+' 撤回至「'+esc(x.label)+'」前</button>').join('')+'<div class=rule></div><button class="sub wide" onclick="snapshot()">保存当前快照</button>'+(active().snaps||[]).map((v,i)=>'<button class=item onclick="update(&quot;恢复快照&quot;,copy(active().snaps['+i+']),true)">快照 '+(i+1)+'</button>').join('')+'</div>')}
 canvas.classList.remove('brush');if(panel===5||panel===6)dynamic(a);if(panel===7)curvePanel(a);resetCards(a);bind();basicQuick(a);installProbes(a);if(panel===8)createPad(a);a.scrollTop=sc;guideBar()
}
function snapshot(){
 if(isBack)return toast('回传窗口不保存历史快照')
 const f=active();f.snaps=[...(f.snaps||[]).slice(-11),copy(d)]
 send({op:'snap',id,snaps:f.snaps});showPanel()
}
function rotate(i){resetView=true;update('旋转',{rotation:((d.rotation||0)+i+4)%4})}
function preset(i){
 let next=clearLook(),input=presets[i][1],base={}
 for(const k of Object.keys(input))if(k in next)base[k]=next[k]
 update(presets[i][0],i?{...next,...input,preset:i,styleBefore:base}:next,true)
}
function tab(i){if(guide?.panel!==i)guide=null;if(padGesture)endPad();clearProbe();matteRequest=null;if(styleDraft&&i!==1)return leaveStyle(()=>tab(i));if(i===1&&panel!==1)stockGroup=stored('stockTab',true);const changedPanel=i!==panel;refine=pickingColor=false;inspectExposure=0;if([5,6].includes(panel)&&i!==panel){overlay=-1;render()}if(panel===2&&i!==2)fullView();panel=i;showPanel();$('inspector').scrollTop=0;if(changedPanel)glide($('inspector'));draw()}
function testPatch(){
 if(!(d.model>=0))return
 if(busy){if(job==='patch'){queued=current();send({op:'cancel'})}return}
 job='patch';renderClock=performance.now();busy=true;patchKey=patchSignature();send({op:'patch',...current()});txt('message','正在准备局部试算…');$('stop').hidden=false
}
function fullView(){patchKey='';if(aiMode){aiMode=false;split=false;resetView=true;render()}updateAI();draw()}
function schedule(){if(!renderPending){renderPending=true;requestAnimationFrame(()=>{renderPending=false;render(true)})}clearTimeout(qualityTimer);qualityTimer=setTimeout(()=>render(),160)}
let lastCPUPreview=0,lastDirectTicket=0,lastFinalTicket=0
function render(fast=false){
 if(!id)return
 if(!fast){cancelAnimationFrame(pendingFast);pendingFast=null;clearTimeout(qualityTimer)}
 if(!onDetail())clearDetail()
 ticket++
 if(!fast)lastFinalTicket=ticket
 if(!fast&&recallPreview())return
 if(fast){
  const precise=precisionPass(),tone=!precise&&!onDetail()&&tryTone()
  if(precise||tone||liveGrade()){
   if(onDetail()){
    if(precise)precisionPass(true)
    else liveGrade(true)
   }
   lastDirectTicket=ticket;return
  }
 }
 const state=fast&&!styleDraft?{id,d}:previewState()
 const padGrade=state.d.palette||state.d.rollLook?.params?.palette
 const tonePreview=panel===0&&fast&&!['sharp','noise','clarity','texture','chromaNoise','glow','grain','vignette'].some(k=>d[k]||d.rollLook?.params?.[k])
 if(!isNegative(active())&&!padGrade&&(panel===1||tonePreview)&&room==='edit'&&renderedId===id&&device&&$('gpuPreview').checked&&!resetView&&!whole&&!aiMode&&overlay===-1&&!d.synthetic&&!d.masks?.length&&!d.curves&&!d.emulsion){
  send({op:'colorPass',...state,ticket})
  // Give the GPU the interactive frames, keeping periodic CPU + histogram
  // checkpoints. The release/change handler always requests the full pass.
  if(fast&&(tonePreview||panel===1)&&pipeline&&!gamutWarning&&$('orig')._pixels&&performance.now()-lastCPUPreview<104)return
 }
 lastCPUPreview=performance.now()
 const tone=fast&&rawToneKey(state.d)
 if(tone){
  if(toneRequests.size>=16)toneRequests.delete(toneRequests.keys().next().value)
  toneRequests.set(ticket,{key:tone,values:toneParams(state.d)})
 }
 send({op:'preview',autoHDR:defaultRaw(active()),gpuTone:!!tone,shared:bridgeEnabled,arrival:!fast&&!styleDraft&&resetView&&!overview&&!developedPhoto(active())&&(room==='edit'||room==='roll'||sheetVisible()),limit:active()?._safeSize||previewLimit(),needInfo:!active()?.w,ticket,overlay,...state,fast,zoomAI:aiMode})
}
const recentBases=new Map()
let sourceFrame=null,sourceVersion=-1
function fetchimg(path){let im=new Image;im.src='/'+path;return im.decode().then(()=>im)}
function draw(){
 if(!id)return
 queueWings()
 let W=w*z,H=h*z,sw=canvas.clientWidth,sh=canvas.clientHeight
 dx=Math.min(W*.5,Math.max(-W*.5,dx));dy=Math.min(H*.5,Math.max(-H*.5,dy))
 Object.assign(img.style,{width:W+'px',height:H+'px',left:(sw-W)/2+dx+frameOffset()+'px',top:(sh-H)/2+dy+'px'})
 let k=Math.max(0,Math.min(1,.5+((divider-.5)*sw-dx-frameOffset())/W))
 $('out').style.clipPath='inset(0 0 0 '+(split?k*100:0)+'%)';$('out').style.visibility=peek?'hidden':''
 $('divider').style.left=k*100+'%';$('divider').hidden=!split||peek;$('compare').classList.toggle('on',split)
 $('left').hidden=!split&&!peek;$('right').hidden=peek||(!split&&!(d.model>=0)&&!d.hdr&&overlay===-1);txt('right',inspectExposure!==0?'检查高光 · '+inspectExposure.toFixed(1)+' EV · 不导出':overlay>=0?'蒙版覆盖 · 不导出':overlay===-2?'红色越浓增益越高 · 0 至 +2 EV · 不导出':aiMode?models[d.model]?.[0]+' · '+(d.mix??40)+'%':whole?'整张 AI · '+d.mix+'%'+(extended&&d.hdr?' · HDR':''):d.model>=0?'全图调整 · AI 待生成':d.hdr?(extended?'HDR 实时 · P3':'HDR · SDR 映射'):'调整后')
 $('backImage').hidden=!aiMode;txt('zoom',Math.round(actualZoom()*100)+'%');detailView(k)
 let p=$('point');p.hidden=protectedPhoto()||panel!==2||aiTab!=="device"||aiMode||(whole&&!pickRegion)||!(d.model>=0)
 if(!p.hidden){
 let [fw,fh]=outputSize(false),size=d.model===5?128:384,fwid=Math.min(1,size/fw),fhei=Math.min(1,size/fh)
 Object.assign(p.style,{width:fwid*100+'%',height:fhei*100+'%',left:Math.max(0,Math.min(1-fwid,(d.px??.5)-fwid/2))*100+'%',top:Math.max(0,Math.min(1-fhei,(d.py??.5)-fhei/2))*100+'%'})
 }
}
function outputSize(up=true){
 let a=active(),W=a?.w||1,H=a?.h||1;if(d.rotation%2)[W,H]=[H,W]
 let c=1-(d.crop||0)/100,r=d.ratio||W/H,s=up&&d.up?[1,1,1,2,4,4][d.model]||1:1
 return [Math.round(Math.min(W,H*r)*c)*s,Math.round(Math.min(H,W/r)*c)*s]
}
function actualZoom(){return aiMode?z:w*z/Math.max(1,outputSize(false)[0])}
function fit(){dx=dy=0;const bounds=editBounds();z=Math.min(bounds.width/w,bounds.height/h);if(aiMode)z=Math.min(z,4);draw()}
function scaleBy(k,x=0,y=0){let a=Math.min(15,Math.max(.015,z*k))/z;dx=x+(dx-x)*a;dy=y+(dy-y)*a;z*=a;draw()}
function toggle(){split=!split;divider=.5;draw()}
canvas.onwheel=e=>{if(focusScroll(e))return;e.preventDefault();let r=canvas.getBoundingClientRect();scaleBy(Math.exp(-e.deltaY*.0015),e.clientX-r.left-r.width/2-frameOffset(),e.clientY-r.top-r.height/2)}
canvas.onpointerdown=e=>{if(e.button!==0||!id||e.target.closest('#empty'))return;if(flight?.el&&!flight.waiting)endFlight();canvas.setPointerCapture(e.pointerId);if(!protectedPhoto()&&(probeStart(e)||startShape(e)||(!e.target.closest('#divider')&&penDown(e))))return;drag={x:e.clientX,y:e.clientY,dx,dy,line:e.target.closest('#divider'),point:e.target.closest('#point'),old:e.target.closest('#point')?copy(d):null}}
canvas.onpointermove=e=>{if(probeDrag){probeMove(e);return}if(shapeDrag){moveShape(e);return}if(painting){const samples=e.getCoalescedEvents?.();if(samples?.length)for(const p of samples)strokePoint(p);else strokePoint(e);return}if(!drag)return;if(drag.line)divider=Math.min(.99,Math.max(.01,(e.clientX-canvas.getBoundingClientRect().left)/canvas.clientWidth))
 else if(drag.point){let r=img.getBoundingClientRect();d.px=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));d.py=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))}
 else{dx=drag.dx+e.clientX-drag.x;dy=drag.dy+e.clientY-drag.y}draw()}
canvas.onlostpointercapture=()=>{finishProbe();queueWings();if(shapeDrag){finishDrag("移动蒙版",shapeDrag);shapeDrag=null;showPanel()}penUp();if(drag?.point)finishDrag('移动 AI 选区',drag.old);drag=null}
canvas.ondblclick=e=>{if(e.target.closest('#point'))testPatch();else fit()}
$('peek').onpointerdown=()=>{peek=true;draw()}
window.onpointerup=window.onblur=()=>{if(peek){peek=false;draw()}}
window.onresize=()=>{
 if(arrivalLayer)updateArrival(active(),arrivalLayer._source)
 endFlight();placePaper();queueWings();if(room!=='roll'&&room!=='print'&&!printMode)fit()
 clearTimeout(resizeTimer)
 resizeTimer=setTimeout(()=>{
  if(!id)return
  if(room==='print'||printMode)layoutPage()
  if(!aiMode&&frameStats&&!lastFast&&Math.max(w,h)<Math.min(previewLimit(),Math.max(...outputSize(false)))*.91)render()
 },260)
}
window.onkeydown=e=>{if(folio?.scene){if(e.key==='Escape'){e.preventDefault();resetDelivery()}return}if(e.target.closest('.actionSheet')||e.target.matches('input,select,textarea')||document.querySelector('dialog:modal'))return
 if(room==='roll'&&overview){
  if(e.key==='Escape'&&coil){closeCoil();return}
  if(e.ctrlKey&&['1','2','3','4'].includes(e.key)){e.preventDefault();setShelfMode(['folders','rack','lanes','list'][+e.key-1])}
  else if(e.ctrlKey&&e.key.toLowerCase()==='o'){e.preventDefault();chooseAlbumSource(true)}
  else if(e.ctrlKey&&e.key.toLowerCase()==='f'){e.preventDefault();$('albumFilter').focus()}
  return
 }
 if(e.key==='Escape'&&probe){finishProbe();clearProbe();showPanel();return}
 if(e.key==='Escape'&&room==='roll'&&!overview){albumHome();return}
 if(e.ctrlKey){let a={z:()=>historyMove(e.shiftKey),y:()=>historyMove(true),o:()=>chooseAlbumSource(),c:copyEdits,v:pasteEdits,e:exportBox,p:()=>openLab(),s:()=>styleDraft?saveStyle():applySet(),a:checkAll}[e.key.toLowerCase()];if(a){e.preventDefault();a()}return}
 if(room==='roll'&&e.key==='Enter'){library(false);return}
 if(e.key==='Escape'&&room!=='roll'){backRoom();return}
 if(e.code==='Space'&&room==='roll'){e.preventDefault();toggleSelection();return}
 if(e.code==='Space'){e.preventDefault();peek=true;draw()}
 if(room==='print'&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const dir=e.key==='ArrowLeft'?-1:1;if(e.shiftKey)nextPaper(dir);else proofStep(dir);return}
 if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1);if(/^[0-5]$/.test(e.key))rate(+e.key);if('hmcj'.includes(e.key)&&room!=='edit')library(false);if(e.key==='h')tab(5);if(e.key==='m')tab(6);if(e.key==='j')toggleClip();if(e.key==='c')tab(7);if(e.key==='g')library(true);if(e.key==='e')library(false);if(e.key==='\\')toggle()}
window.onkeyup=e=>{if(e.code==='Space'){peek=false;draw()}}
function professional(){if(!id)send({op:'library'});else showAction($('rr'))}
function rr(edited){$('rr').close();if(busy)return toast('请先完成当前任务');job='rr';send({op:'rr',...current(),edited})}
// Managed rolls own their full sequence. Loose selections may span directories.
function exportRoll(){
 const folder=frameFolder(active()),roll=loadedAlbum()
 if(!folder||roll&&!roll.temp)return sequence
 return sequence.filter(f=>frameFolder(f)===folder)
}
function batch(){return $('range').value==='roll'?exportRoll():$('range').value==='all'?sequence:$('range').value==='checked'?sequence.filter(f=>checked.has(f.id)):[active()]}
function exportBox(paper=room==='print'){
 if(styleDraft)return leaveStyle(()=>exportBox(paper))
 if(room==='output'){if(busy)$('receipt').hidden=false;return}
 if(overlay!==-1||aiMode){overlay=-1;aiMode=false;render()}
 if(!id)return toast('请先导入照片');if(busy)return toast('当前任务尚未完成')
 const total=exportRoll().length
 $('range').innerHTML=(checked.size?'<option value=checked>已选 · '+checked.size+' 张</option>':'')+'<option value=one>当前照片</option><option value=roll>当前整卷 · '+total+' 张</option>'+(total<sequence.length?'<option value=all>整个胶片栏 · '+sequence.length+' 张</option>':'')
 printMode=paper===true&&!barePrint&&(printSource===id||room==='print'&&refreshProof)&&!isBack
 $('withPaper').hidden=!printMode;$('printCheck').checked=printMode
 $('range').disabled=false;if(barePrint&&room==='print')$('range').value=printBatch()?'checked':'one';if(printMode)$('range').value=contactMode?(checked.size?'checked':'roll'):printBatch()?'checked':'one'
 goRoom('output');document.body.classList.toggle('printing',printMode)
 $('fmt').disabled=false;$('limit').disabled=false
 if(isBack){$('range').innerHTML='<option value=one>回传 RapidRAW 副本</option>';$('fmt').value='tif';$('fmt').disabled=true;$('limit').value='0';$('limit').disabled=true;$('dest').hidden=true}
 $('customTitle').value='';nameKey='';$('grades').hidden=$('locationRow').hidden=$('names').hidden=isBack;if(isBack)setGrade(3);else if(!$('export').dataset.initial){setGrade(gradeIndex);$('export').dataset.initial='1'};$('export').show();togglePaperExport()}
let gradeIndex=0,nameSeq=0,nameKey='',nameData,delivery
function setGrade(i){
 rememberGrade();gradeIndex=i
 if(i===3&&!isBack&&prefs.pro){putControls(prefs.pro);txt('qp',$('quality').value)}
 deferPreferences()
 Array.from($('grades').children).forEach((b,n)=>{b.classList.toggle('chosen',i===n);b.setAttribute('aria-pressed',String(i===n))})
 $('customExport').hidden=i!==3||isBack
 if(i<3){
  $('fmt').value=['jpg','jpg','spng16'][i];$('limit').value=[0,3840,0][i]
  $('quality').value=i===1?90:96;txt('qp',$('quality').value)
 }
 if(id&&room==='output')summary()
}
function describeExport(f){
 let item=batch()[0],mode=isBack?'original':$('naming').value
 let smart=['qwen','smart'].includes(mode)
 $('customNameRow').hidden=!smart||batch().length!==1
 let custom=$('customNameRow').hidden?'':$('customTitle').value.replace(/[^\u4e00-\u9fffA-Za-z0-9_-]/g,'').slice(0,18).replace(/^[-_]+|[-_]+$/g,'')
 let key=item.id+mode
 if(key!==nameKey){
  nameKey=key;nameData=null;nameSeq++
  if(mode!=='original')send({op:'namePreview',id:item.id,smart:smart?mode:false,request:nameSeq})
 }
 let ext={print:'jpg',jpg:'jpg',p3jpg:'jpg',hdr:'jpg',linear:'tif',pq:'heic',stif:'tif',spng:'png',spng16:'png',copy:item.name.split('.').pop()}[f]||f
 let suffix=f==='print'?'-Print':f==='copy'?'':['hdr','linear','pq'].includes(f)?'-HDR':'-Luma'
 let title=[nameData?.date,custom||nameData?.title||item.name.replace(/\.[^.]+$/,'')].filter(Boolean).join('_')
 $('modelHint').hidden=!smart
 txt('modelHint',mode==='qwen'?'本机 Qwen · 可能需要数分钟，超时转快速识别。':'本机 MobileNet · 仅分析原片缩略图，低置信度保留原名。')
 $('dateRow').hidden=f==='copy'
 txt('example',!nameData&&mode!=='original'?(smart?'正在识别首张场景…':'读取拍摄日期…'):(smart&&!custom&&!nameData?.title?'未识别 · ':nameData?.fallback?'快速识别 · ':'')+(mode!=='original'&&!nameData?.date?'无拍摄日期 · ':'')+title+suffix+'.'+ext)
 txt('recipe',['JPEG · sRGB · 原尺寸 · 质量 96','JPEG · sRGB · 长边至多 3840 px · 质量 90','PNG · sRGB · 原尺寸 · 16 位无损','自定义 · '+$('fmt').selectedOptions[0].textContent][gradeIndex])
 txt('purpose',isBack?'将临时副本回传专业显影。':['适合 Windows、Mac 和 iPhone 查看。使用 SDR 映射，保留完整分辨率。','适合聊天分享与相册同步。缩小大图，减小文件体积。','适合保留 SDR 调整层次。文件较大，广色域和 HDR 母版请选专业。','长边填 0 保留原尺寸。广色域和 HDR 需要支持相应色彩管理的查看器。'][gradeIndex])
}
function revealResult(){
 if(delivery?.path)send({op:'reveal',file:delivery.path})
}
function beginReceipt(total){
 $('printNow').hidden=true;
 delivery={start:Date.now(),n:total??batch().length,idx:1,dir:dest,errors:[]}
 $('receipt').hidden=true;$('showReceipt').hidden=$('abortExport').hidden=$('abortExport').disabled=false;stackDelivery()
 $('findExport').hidden=true;txt('abortExport','取消导出');txt('receiptError','');txt('receiptPath',dest)
 txt('receiptTitle','正在导出');txt('receiptStep','准备处理');$('receiptBar').removeAttribute('value')
 clockReceipt()
}
function clockReceipt(){
 if(!delivery||delivery.done)return
 const sec=Math.floor((Date.now()-delivery.start)/1000)
 txt('elapsed',Math.floor(sec/60)+' 分 '+sec%60+' 秒')
}
setInterval(clockReceipt,1000)
function updateReceipt(v){
 let r=delivery
 if(!r||r.done)return
 const bar=$('receiptBar')
 if(v.index){r.idx=v.index;txt('receiptTitle','正在导出  '+r.idx+' / '+r.n)}
 if(v.stage){
  txt('receiptStep',v.stage)
  if(v.phase){
   bar.max=r.n*3;bar.value=(r.idx-1)*3+v.phase-1
   txt('receiptStep',v.phase+' / 3 · '+v.stage)
  }else if(r.n===1)bar.removeAttribute('value')
  else{bar.max=r.n;bar.value=r.idx-1}
 }
 if(v.progress){bar.max=r.n;bar.value=r.idx-1+(v.contact?1:.25)*v.progress/v.total;txt('receiptStep',(v.contact?'合成印样 · ':'模型推理 · ')+v.progress+' / '+v.total)}
 if(v.saved){r.printable=v.printable;r.path=v.path;txt('receiptPath',v.path);bar.max=r.n;bar.value=r.idx}
 if(v.failed||v.fallback||v.error&&!v.bad){r.errors.push(v.reason||v.note||v.error);txt('receiptError',r.errors.at(-1))}
 if(v.done){
  clockReceipt();r.done=true
  $('abortExport').hidden=true
  $('printNow').hidden=!r.printable;$('findExport').hidden=!r.path
  bar.max=r.n;bar.value=count+failed
  txt('receiptTitle',v.cancelled?'导出已取消':!count?'导出失败':failed?'部分导出成功':'导出完成')
  txt('receiptStep','已保存 '+count+' / '+r.n+' 张'+(failed?' · '+failed+' 张失败':'')+(count>1?' · 下方显示最后一张':''))
 }
 deliveryUpdate(v,r)
}
function summary(){
 const rollOption=$('range').querySelector('[value=roll]')
 if(rollOption){const total=exportRoll().length;if(rollOption.dataset.total!==String(total)){rollOption.dataset.total=total;rollOption.textContent='当前整卷 · '+total+' 张'}}
 let f=$('fmt').value,n=batch().length,ai=batch().filter(x=>x.d.model>=0&&x.d.mix!==0).length
 $('exifrow').hidden=isBack||(!printMode&&f==='copy')||printMode&&contactMode
 $('keepGPS').disabled=!$('keepExif').checked
 syncOutputChoices(n)
 if(!n){$('submit').disabled=true;return}
 if(!printMode||!contactMode)describeExport(printMode?'print':f)
 if(printMode){
  txt('printLabel',contactMode?'接触印样 · '+sheetRows().length+' 帧':catalog[layoutKey.paper].name+' · '+n+' 张')
  txt('recipe',contactMode?'接触印样 · '+sheetRows().length+' 帧 · '+Math.ceil(sheetRows().length/layoutKey.perPage)+' 页':'冲印文件 · JPEG · sRGB · 质量 98')
  txt('purpose',$('paperSize').textContent+' · '+layoutKey.dpi+' PPI')
  $('needsHDR').hidden=true;$('submit').disabled=busy||refreshProof||printSource!==id
  mountedDetails();txt('summary',contactMode?'按帧号分组 · 从 Luma-Contact-01.jpg 开始':(n>1?'逐张生成 · 独立构图 · 同名自动编号':'完成后可直接打印'))
  txt('submit',refreshProof||printSource!==id?'正在读取照片…':contactMode?'生成接触印样':'冲印导出 '+n+' 张');return
 }
 $('qualityrow').hidden=!['jpg','p3jpg','hdr','pq'].includes(f);$('longrow').hidden=f==='copy'
 let size=outputSize();let scale=$('limit').value>0?Math.min(1,+$('limit').value/Math.max(...size)):1
 txt('summary',isBack?'只更新 RapidRAW 提供的临时 TIFF，原片保留。':f==='copy'?'逐字节复制原文件，保留原有元数据和 HDR 信息。':(n===1&&batch()[0]===active()?size.map(v=>Math.round(v*scale)).join(' × ')+' px · ':'')+(f==='pq'?'Display P3 · 10 位 PQ，需兼容的 HDR 查看器。':f==='hdr'?'Ultra HDR · Display P3 底图。':f==='linear'?'线性 Display P3 · 浮点 HDR。':['jpg','spng'].includes(f)?'sRGB · 8 位。':['spng16','stif'].includes(f)?'sRGB · 16 位。':f==='p3jpg'?'Display P3 · 8 位。':'Display P3 · 16 位。')+($('keepExif').checked&&$('keepGPS').checked?'含原片已有定位。':'不复制定位。')+(ai?ai+' 张使用 AI，优先复用生成结果。':'')+'同名自动编号。')
 const missing=['hdr','linear','pq'].includes(f)?batch().filter(r=>!r.d.hdr).length:0
 $('needsHDR').hidden=!missing
 if(missing)txt('enableBatch','为 '+missing+' 张照片启用 HDR…')
 $('submit').disabled=busy||!!missing||f!=='copy'&&!$('limit').validity.valid
 txt('submit',isBack?'保存并回传':(batch().some(changed)&&f!=='copy'?'应用并导出 ':'导出 ')+n+' 张')
}
$('limit').onchange=summary
function batchEnableHDR(){
 const rows=batch().filter(r=>!r.d.hdr)
 if(rows.some(f=>f.locked))return toast('请先解锁未开启 HDR 的照片')
 confirmEdit('批量启用 HDR','没有增益图时按亮度估算。','启用并预览',()=>{
  for(let f of rows){
   f.undo.push({label:'启用 HDR',d:copy(f.d)});f.redo=[]
   f.d={...f.d,hdr:true,compress:f.d.compress??0,fill:f.d.fill??0}
   rememberDraft(f);if(f.id===id){d=f.d;stageChange();showPanel();render()}
  }
  tiles();summary()
 })
}
function startExport(committed=false,confirmed=false){
 if(busy)return
 if(printMode&&(refreshProof||printSource!==id))return toast('正在读取照片…');if(printMode)return makePage(confirmed)
 if(!batch().length)return; if(!confirmed&&$('fmt').value!=='copy'){
  let gen=batch().filter(f=>f.d.model===5&&f.d.mix>0&&!(f===active()&&whole))
  if(gen.length)return confirmEdit('导出并生成整张','其中 '+gen.length+' 张需要整图重绘，可能耗时数十分钟。','确认导出',()=>startExport(false,true))
 }
 if(busy)return;if(['hdr','linear','pq'].includes($('fmt').value)&&batch().some(f=>!f.d.hdr)){batchEnableHDR();return}if(!committed&&$('fmt').value!=='copy'&&batch().some(changed))return applySet(batch(),()=>startExport(true,true));flush();job='export';busy=true;count=failed=0
 completed=[];$('reopen').hidden=true;if(!isBack)beginReceipt();send({op:'export',customTitle:$('customNameRow').hidden?'':$('customTitle').value,naming:isBack?'original':$('naming').value,capture:!isBack&&$('capture').checked,exif:!isBack&&$('keepExif').checked,gps:$('keepGPS').checked,format:$('fmt').value,limit:+$('limit').value,quality:+$('quality').value,back:isBack,batch:batch().map(f=>({id:f.id,d:f.d}))})
 $('submit').disabled=true
}
function receive(v){
 if(v.finishSerial){proofComplete(v);return}
 if(v.vault){showVault(v.vault);return}
 if(v.material){installMaterial(v);return}
 if(v.verified){verifiedPreview(v);return}
 if(v.arrival){receiveArrival(v);return}
 if(v.surface){receiveSurface(v);return}
 if(v.fullWindow!=null){fullWindow=!!v.fullWindow;return}
 if(v.scanKey&&v.scanKey!==directoryTicket)return
 if(v.paletteProof){padReceive(v);return}
 if(v.matteReady){receiveMatte(v);return}
 if(lockReceived(v))return
 if(v.customStocks&&!v.init){acceptStocks(v);return}
 if(receiveOnline(v))return
 if(v.joinFrames){joinResult(v);return}
 if(v.laneImage){drawLaneImage(v);return}
 if(receiveRolls(v)||receiveStyle(v))return
 if(v.inkPreview){receiveInk(v);return}
 ingestSource(v)
 if(v.init&&!v.back){send({op:'sources'});send({op:'rolls'})}
 if(v.nameInfo){if(nameSeq===v.request){nameData=v.nameInfo;if($('export').open)summary()}return}
 if(job==='export'&&!isBack)updateReceipt(v)
 if(v.exitRequest){requestExit();return}
 if(v.screens){if(JSON.stringify(screenInfo)!==JSON.stringify(v.screens)){screenInfo=v.screens;refreshSurface()}}
 if(v.savedSet)savedSet()
 if(v.scene){developedRAM.delete(v.scene);developedFrames.delete(v.scene);photosInMemory.delete(v.scene);if(v.scene===id)freeCrop()}
 if(v.scene===id&&v.signature===signature()){
  whole=true;aiMode=false;split=true;divider=.5;resetView=true;render();updateAI();toast('整张已生成 · 拖动对比后应用')
 }
 if(v.detail){applyTile(v);return}
 if(v.init){send({op:'connections'});$('lastSession').hidden=!v.recent;films=v.films;if(v.customStocks)acceptStocks(v);isBack=v.back;txt('message','就绪');if(isBack){$('labButton').hidden=true;$('folder').hidden=true;$('exportBtn').textContent='回传 RapidRAW'}}
 if(v.dest){dest=v.dest;if($('cloudReview').open)txt('cloudSavePath',dest);txt('prefDestination',dest);txt('pagePath',dest);txt('destlabel',dest);txt('destination',dest);$('destlabel').title=dest}
 if(v.select&&!v.items){openFile(mainFrame(files.find(f=>f.id===v.select)));library(false)}
 if(v.items){
 send({op:'vaultStatus'})
 const direct=!!coil&&albumLanding?.coil===coil&&albumPath(v.origin||v.folder)===albumPath(coil.r.path)
 if(coil&&!direct)dissolveCoil()
 if(!direct)coilBookmark=null
 proofBatch++;styleLast=null;styleDraft=null
 currentFolder=v.origin||v.folder;resumeAlbum=!!v.resume
 overview=direct||!!v.resume&&!isBack
 if(v.replace){developedRAM.clear();trimTextures(0);scanIndex=-1;warmAfter=0;clearTimeout(warmAgain);scanDirection=1;flush();files=[];checked.clear();$('search').value='';$('rating').value='0'}
 const existing=new Set(files.map(f=>f.id))
 let drafts=null
 if(v.items.length>144&&!isBack){
  try{drafts=new Set(Object.keys(localStorage).filter(k=>k.startsWith('luma.draft.')).map(k=>k.slice(11)))}catch{}
 }
 for(const f of v.items)if(!existing.has(f.id)){
  files.push(fileRecord(f,drafts));existing.add(f.id)
 }
 txt('foldername',v.folder);$('foldername').title=v.folder;$('folderVacant').hidden=true;albumActions();tiles();openFile(mainFrame(files.find(f=>f.id===(shelfPick||v.select)))||sequence[0]);shelfPick=null;$('lastSession').hidden=isBack
 if(direct)showFrames(true)
 else if(overview){goRoom('roll');renderAlbumList()}
 else if(!isBack&&(files.length>1||!!v.origin)){showFrames(true)}
 else library(false)
 }
 if(v.thumb){if(importState?.picked)coverThumb(v.thumb);let f=recordsById.get(v.thumb);if(deckKeys.has(v.thumb)||sampleNodes.has(v.thumb)||v.thumb===id)queueWings();if(f){f.thumb=true;showStripLook(f,f._proof||f.id+'-hd.jpg');if(f.d.rollLook||f.d.palette||styleDraft)scheduleStripLooks(120);if(f.id===id){prepareFrame(f);resumeTravel()}};if(v.thumb===id)updateRoll();if(v.thumb===id&&!$('loading').hidden)$('loading').style.backgroundImage='url("/'+id+'-hd.jpg")'}

 if(v.thumb===id&&panel===1)styleRecipes().forEach((_,i)=>updateSample(i))
 if(v.info===id){Object.assign(active(),{w:v.w,h:v.h,meta:v.exif,peak:v.peak,sky:v.sky,ultra:v.ultra,pq:v.pq,linearRaw:!!v.linearRaw});statusText();if(!protectedPhoto()&&v.peak>1&&d.hdr===undefined&&Object.keys(d).every(k=>k==='rating'||k==='rollLook')&&!changed(active())){d.hdr=true;d.compress=0;d.fill=0;active().applied=copy(d);if(!v.autoHDR)render()}
 if(!protectedPhoto()&&d.model===5&&d.up&&outputSize(false).reduce((a,b)=>a*b)>4200000&&d.genSize===0){
  d.up=false;stageChange();toast('旧版 4× 超出容量，已预选原片分块 1×。点击应用后保存。');render()
 }
 if(panel===2&&aiTab==='device'||[5,6].includes(panel))showPanel();txt('meta',v.exif)}
 if(v.matched===id)update('参考色彩',{stats:v.stats,match:48,ref:v.reference})
 if(v.render&&v.render>lastDirectTicket&&v.id===id&&(!cropIntent||v.render>cropIntent.baseline)&&(ticket===v.render||v.fast&&v.render>seq&&v.render>lastFinalTicket)){
 let t=v.render
 const recalled=v.recalled;delete v.recalled
 if(v.diskPixels){
  baseTransfer?.abort();sourceVersion=v.version
  sourceFrame=Promise.resolve(v.diskPixels);delete v.diskPixels
  if(v.budget)ramBudget=v.budget
 }
 else if(recalled){sourceFrame=Promise.resolve(recalled.a);sourceVersion=v.version}
 else if(sourceVersion!==v.version||!sourceFrame){
  baseTransfer?.abort();baseTransfer=new AbortController()
  sourceVersion=v.version
  const cached=recentBases.get(!!v.fast)
  if(cached?.version===v.version&&cached.id===id)sourceFrame=Promise.resolve(cached.bytes)
  else{
   const signal=baseTransfer.signal
   sourceFrame=readFrame(v.before+'?v='+v.version,v.w,v.h,signal).then(bytes=>{
    if(!signal.aborted&&v.id===id)recentBases.set(!!v.fast,{version:v.version,id,bytes})
    return bytes
   })
  }
 }
 if(!v.fast)previewTransfer?.abort();previewTransfer=new AbortController()
   const mapped=v.payload
   if(mapped){delete v.payload;v.claimed=true}
   Promise.all([sourceFrame,v.same?sourceFrame:recalled?.b||mapped||readFrame(v.after+'?v='+t,v.w,v.h,previewTransfer.signal),graphicsGate]).then(([a,b])=>{
 if(v.gpuTone&&(!toneRequests.has(t)||!device))return;if(t<=seq||t<=lastDirectTicket||v.id!==id||cropIntent&&t<=cropIntent.baseline||t!==ticket&&(!v.fast||t<=lastFinalTicket))return;seq=t;if(!painting&&!probeDrag&&t===ticket)$('ink').width=1
 if(!v.fast&&!recalled&&t===ticket&&active().linearRaw&&!styleDraft&&!v.whole&&!aiMode&&overlay===-1&&!(d.model>=0))bankView(active(),signatureFor(active()),a,mapped?b.slice():b,v)
 paintPair(a,b,v)

 if(t===ticket)frameGeometry=geometryKey(d)
 noteSubmission(t)
 lastFast=v.fast
 if(!aiMode&&overlay===-1&&!v.gpuTone){
  sampleBuffer={id:v.id,bytes:b,W:v.w,H:v.h}
  if(!v.fast&&room==='edit'&&window.requestIdleCallback)requestIdleCallback(()=>{
   if(id===v.id&&seq===t&&ticket===t&&room==='edit'&&!drag&&!painting&&sampleBuffer){const proof=transferSurface();rememberProof(active(),proof,Math.max(proof.width,proof.height))}
  })
 }
 if(room==='output'&&!v.fast)syncOutputThumb();finishArrival();whole=v.whole;if(renderedId!==id){renderedId=id;if(room==='edit'||room==='output')revealPhoto(img)}updateRoll(true);if(t===ticket&&!v.fast)refreshPrintSource();if(labPhoto===id&&t===ticket&&!v.fast&&sampleBuffer)openLab();updateAI();$('loading').hidden=true;$('photo').hidden=false
 let newRatio=Math.abs(w/h-v.w/v.h)>.01,adjust=w/v.w;w=v.w;h=v.h
 if(resetView||newRatio){resetView=false;fit()}else{z*=adjust;draw()}
 if(!v.fast&&t===ticket){
  requestMaterial()
  endCropOnFrame(t)
  if(room==='edit'&&panel===3)prepareCrop()
  if(sheetVisible()&&sampleBuffer?.surface)rememberProof(active(),sampleBuffer.surface,Math.max(v.w,v.h))
 }
 resumeTravel();frameStats=v;updateScope();values=v.hist;drawHistogram();txt('perf',recalled?'RAM':v.ms+' ms')
 }).catch(e=>{
  if(t!==ticket||id!==v.id||e?.name==='AbortError')return
  sourceVersion=-1;sourceFrame=null
  if(!active()._safeSize&&Math.max(v.w,v.h)>1920){
   active()._safeSize=1920;render();return
  }
  stopCrop();endFlight();toast('预览读取失败，请重新选择照片')
 }).finally(()=>retireMappings(mapped))}
 if(v.stage){if(job==='patch')txt('flash',v.stage+' · '+(models[d.model]?.[1]||''));busy=true;stage=v.stage;txt('message',stage);$('stop').hidden=false;$('track').hidden=true}
 if(v.index){record(v.index+' / '+v.count+'  '+v.stage)}
 if(v.progress){
 if(job==='scene')txt('flash','整图生成中 · '+Math.round(v.progress/v.total*100)+'%')
 $('track').hidden=false;$('progress').style.width=100*v.progress/v.total+'%';let left=v.seconds*(v.total-v.progress)/v.progress;txt('message',stage+'   '+v.progress+' / '+v.total+'   '+v.seconds+' s'+(v.progress>=3&&left>5?' · 约剩 '+(left>90?Math.ceil(left/60)+' 分钟':Math.ceil(left)+' 秒'):''))}
 if(v.ready===id&&panel===2&&d.model>=0&&patchKey===patchSignature()){aiMode=split=resetView=true;divider=.5;render();updateAI();toast('局部完成 · '+v.elapsed+' 秒')}
 if(v.saved){if(!v.back){completed.push(v.path);$('reopen').hidden=false}count++;record('已写入  '+v.path);if(v.back)toast('已回传 RapidRAW')}
 if(v.failed){failed++;record('失败  '+v.reason);toast(v.reason)}
 if(v.note)toast(v.note)
 if(v.error&&v.tileError){
  if(v.bad===ticket)toast('原片局部读取失败，已保留整幅预览')
  return
 }
 if(v.error&&v.bad===ticket&&!active()?._safeSize&&id&&/memory|allocate|allocation|bad_alloc|内存/i.test(v.error)){
  active()._safeSize=1920;render();return
 }
 if(v.error&&v.bad===ticket){stopCrop();clearArrival()}
 if(v.error&&v.bad===ticket&&sheetVisible()){refreshProof=false;endFlight();if(!pageSource)printSource='';if(printMode)$('submit').disabled=true}
 if(v.error){$('labButton').classList.remove('waiting');labPhoto=null;pendingSave=null;toast(v.error);record(v.error);if(v.bad===ticket){endFlight();$('loading').hidden=true;txt('dims','预览失败')}txt('message','请查看任务记录')}
 if(v.done){txt('flash','');busy=false;if(room==='output')summary();updateAI();$('stop').hidden=$('track').hidden=true;if($('netForm'))drawOnline($('netForm'),false);txt('message',v.cancelled?'已取消':job==='export'?'已导出 '+count+' 张'+(failed?' · '+failed+' 张失败':''):'就绪');job=''
 if(queued){let a=queued;queued=null;if(a.id===id&&panel===2)testPatch()}}
}
$('exportBtn').disabled=true;txt('message','启动本地引擎…');restorePreferences();initAppMenus();showPanel();send({op:'init',limit:previewLimit()});setupHistogram();setupLabTools();workflowReady();initScreen();setInterval(progressLabel,500)
initMeter()
