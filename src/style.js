// Public categories are distinct from the existing tool indices (keyboard shortcuts, undo).
const categories=[[0,'基础调整','sliders-horizontal'],[1,'色彩风格','palette'],[6,'蒙版','blend'],[2,'AI','sparkles'],[4,'历史','history']]
const basicSections=[[0,'光色'],[3,'构图'],[7,'曲线'],[5,'HDR']]
const category=()=>basicSections.some(([k])=>panel===k)?0:panel
let basicIndex=0,styleScope='roll',lookRequest=0,lookPage='',lookSrc=[],styleDraft=null,styleSaving=null,styleSerial=0,styleLast=null,stockGroup=stored('stockTab',true)
function categoriesUI(){
 $('inspector').classList.toggle('writingStyle',!!styleSaving)
 if(category()===0)basicIndex=panel
 const rail=$('tabs')
 if(!rail.childElementCount)for(const [k,label,icon] of categories){
  const button=el('button',ic(icon)+'<span>'+label+'</span>')
  button.onclick=()=>tab(k||basicIndex);button.dataset.panel=k;rail.append(button)
 }
 for(const b of rail.children){const on=+b.dataset.panel===category();b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))}
 $('subTools').hidden=category()!==0
 if(category()===0)$('subTools').innerHTML=basicSections.map(([k,label])=>'<button class="'+(k===panel?'on':'')+'" onclick="tab('+k+')">'+label+'</button>').join('')
 document.body.classList.toggle('rollStyling',panel===1&&wholeScope())
}
const frameFolder=f=>albumPath(String(f?.file||'').replace(/[\\/][^\\/]+$/,''))
function wholeScope(){return !isBack&&styleScope==='roll'&&!!active()&&!!frameFolder(active())}
function styleRows(){const p=frameFolder(active());return files.filter(f=>frameFolder(f)===p&&!f.locked&&f.id!==lockPending)}
function styleRecipes(){
 return stockGroup?activeStocks().map(k=>[stockPairs[k][0],k?{film:k,amount:wholeScope()?strengthFor(k):d.amount??strengthFor(k)}:{},k]):presets
}
function currentStyle(){
 if(!protectedPhoto()&&styleDraft&&styleDraft.folder===frameFolder(active()))return styleDraft.look
 return d.rollLook||null
}
function previewState(){
 const result=current()
 if(!protectedPhoto()&&styleDraft&&frameFolder(active())===styleDraft.folder){
  if(styleDraft.look)result.d.rollLook=styleDraft.look
  else delete result.d.rollLook
 }
 return result
}
function requestSamples(recipes){
 const shared=wholeScope(),source=shared||stockGroup?copy(d):clearLook()
 if(shared)delete source.rollLook
 else if(stockGroup){delete source.film;delete source.amount}
 const samples=recipes.map(([,params,k])=>{
  if(shared)return Object.keys(params).length?{rollLook:{params,mix:100}}:{}
  if(stockGroup&&!k)return Object.fromEntries(labKeys.map(key=>[key,0]))
  return params
 })
 const page=JSON.stringify([id,source,samples])
 if(lookPage!==page){
  lookPage=page;lookSrc=[]
  const first=stockGroup?Math.floor(filmScroll/112)*2:0
  send({op:'looks',request:++lookRequest,id,source,presets:samples,first})
 }
 for(let i=0;i<recipes.length;i++)updateSample(i)
}
function updateSample(i){
 const im=$('look'+i)
 if(!im)return
 const url=lookSrc[i]||(active()?.thumb?id+'-hd.jpg':'')
 if(url&&im.getAttribute('src')!=='/'+url)im.src='/'+url
 im.classList.toggle('pendingLook',!lookSrc[i])
}
function receiveStyle(v){
 if(v.coverGraded){receiveCover(v);return true}
 if(v.stripFrame){acceptStripLook(v);return true}
 if(v.colorPass){paintQuickLook(v);return true}
 if(v.lookReady){
  if(v.request===lookRequest){lookSrc[v.index]=v.url;if(v.lookReady===id)updateSample(v.index)}
  return true
 }
 if(v.rollLookSaved){finishStyle(v.rollLookSaved);return true}
 if(v.error&&styleSaving&&!v.bad){styleSaving=null;showPanel()}
 return false
}
function chooseScope(scope){
 if(styleSaving)return
 if(styleDraft)return leaveStyle(()=>chooseScope(scope))
 styleScope=scope;showPanel()
}
function stylePanel(a,singleExtras){
 const shared=wholeScope(),recipes=styleRecipes(),look=currentStyle()
 const n=shared?styleRows().length:1
 let body=''
 if(!isBack&&frameFolder(active()))body='<div class="seg scopeChoice"><button class="'+(shared?'on':'')+'" onclick="chooseScope(&quot;roll&quot;)">整卷 · '+styleRows().length+' 张</button><button class="'+(!shared?'on':'')+'" onclick="chooseScope(&quot;photo&quot;)">单张</button></div>'
 const sel=stockGroup?currentFilm():shared?(look?!look.filmGroup?look.index:-1:0):d.preset??0
 const name=shared?(loadedAlbum()?.name||String(active().file).split(/[\\/]/).at(-2)):'相机风格'
 body+='<div class=panel><div class="row styleTitle"><b class=cut '+(shared?'translate=no':'')+'>'+esc(name)+'</b></div>'
 body+='<div class="seg styleFamily"><button class="'+(stockGroup&&!padPage?'on':'')+'" onclick="padSelect(false,true)">胶片</button><button class="'+(!stockGroup&&!padPage?'on':'')+'" onclick="padSelect(false,false)">影调</button><button class="'+(padPage?'on':'')+'" onclick="padSelect(true)">调色板</button></div>'
 if(!padPage){
 if(stockGroup)body+=stockChoices(recipes,sel)
 else body+='<div class="looks styleChoices">'+recipes.map(([name],i)=>'<button aria-pressed="'+(i===sel)+'" class="'+(i===sel?'on':'')+'" onclick="chooseLook('+i+')"><img decoding=async id="look'+i+'"><span>'+esc(name)+'</span></button>').join('')+'</div>'
 }
 if(shared){
  const values=look?.tune||{}
  if(look&&!padPage){
   body+='<div class="row fineHeading"><b>整卷微调</b><small class=cut translate=no>'+esc(look.name)+'</small></div><div class=rollSliders>'
   for(const [key,label,min,max,val] of [['mix','强度',0,100,100],['warm','色温',-50,50,0],['contrast','对比度',-50,50,0],['sat','饱和度',-50,50,0]]){
    const value=key==='mix'?look.mix:values[key]??val
    body+='<label><span>'+label+'</span><input type=range min="'+min+'" max="'+max+'" step=".1" value="'+value+'" oninput="tuneRoll(&quot;'+key+'&quot;,+this.value,this)" onchange="settleStyle()"><output>'+value+'</output></label>'
   }
   body+='</div>'
  }
  body+='<div class=styleCommit><button id=discardLook onclick="discardStyle()">取消</button><button class=primary id=commitLook onclick="saveStyle()">应用到整卷 · '+n+' 张</button></div>'
  if(!styleDraft&&styleLast&&styleLast.folder===frameFolder(active()))body+='<button class="wide sub" onclick="undoRollLook()">'+ic('undo-2')+'撤回整卷风格</button>'
 }else if(!padPage)body+=singleExtras
 a.innerHTML=body+'</div>'
 if($('filmRack')){
  const rack=$('filmRack')
  rack.scrollTop=filmScroll
  rack.onscroll=()=>filmScroll=rack.scrollTop
 }
 if(padPage)createPad(a,false);else requestSamples(recipes)
 if(shared){
  restoreButton(a.querySelector('.styleTitle'),'整卷风格',()=>pickRollLook(null))
  restoreButton(a.querySelector('.fineHeading'),'整卷微调',()=>{if(look)pickRollLook({...look,mix:100,tune:{},params:{...look.base}})})
  updateStyleButtons()
 }
}
function updateStyleButtons(){
 if(!$('commitLook'))return
 $('commitLook').disabled=$('discardLook').disabled=!!styleSaving||!styleDraft
 if(styleSaving)txt('commitLook','正在保存…')
 $('inspector').classList.toggle('writingStyle',!!styleSaving)
}
function chooseLook(i){
 if(styleSaving)return
 const [name,base,k]=styleRecipes()[i]
 if(!wholeScope()){if(stockGroup)pickStock(k);else preset(i);return}
 const index=stockGroup?k:i
 pickRollLook(index?{name,index,filmGroup:stockGroup,base,params:{...base},mix:100,tune:{}}:null)
}
function pickRollLook(look){
 if(styleSaving)return
 styleDraft={folder:frameFolder(active()),look}
 showPanel();settleStyle()
}
function tuneRoll(key,value,input){
 if(styleSaving)return
 const look=copy(currentStyle())
 if(!look)return
 if(key==='mix')look.mix=value
 else{look.tune[key]=value;look.params[key]=(look.base[key]||0)+value}
 input.nextElementSibling.textContent=value
 styleDraft={folder:frameFolder(active()),look};proofBatch++;updateStyleButtons();scheduleQuick()
}
function settleStyle(){
 syncTransport()
 proofBatch++;scheduleStripLooks(150)
 cancelAnimationFrame(pendingFast);pendingFast=null;clearTimeout(qualityTimer);render()
}
function discardStyle(){
 if(styleSaving)return
 styleDraft=null;showPanel();settleStyle()
}
function leaveStyle(next){
 if(styleSaving)return toast('正在保存')
 if(!styleDraft)return next()
 confirmEdit('整卷风格尚未应用','保留每张的单独调整。','应用并继续',()=>saveStyle(next),'放弃调整',()=>{discardStyle();next()})
}
function saveStyle(done=null,undo=false){
 if(!styleDraft||styleSaving||pendingSave||busy)return
 const rows=styleRows(),folder=frameFolder(active())
 if(!rows.length||folder!==styleDraft.folder)return
 const token=++styleSerial
 styleSaving={token,done,folder,rows,look:styleDraft.look,previous:d.rollLook||null,undo,
  before:Object.fromEntries(rows.map(f=>[f.id,f.d.rollLook||null])),restore:undo?styleLast.before:null}
 send({op:'saveRollLook',ids:rows.map(f=>f.id),token,look:styleDraft.look,managed:!!loadedAlbum(),restore:styleSaving.restore})
 updateStyleButtons()
}
function finishStyle(token){
 if(styleSaving?.token!==token)return
 const {done,folder,rows,look,previous,undo,before,restore}=styleSaving
 styleLast=undo?null:{folder,previous,before}
 styleDraft=styleSaving=null
 for(const f of rows){
  const actual=restore?restore[f.id]:look
  for(const item of [f.d,f.applied,...f.undo.map(x=>x.d),...f.redo.map(x=>x.d)]){
   if(actual)item.rollLook=actual;else delete item.rollLook
  }
  if(changed(f)||f.draftTimer)writeDraft(f)
 }
 const linked=rollList.find(r=>albumPath(r.path)===folder)
 if(linked){linked.stockLook=look;paintAlbum(linked);syncTransport()}
 if(active()){d=active().d;stageChange();showPanel();settleStyle()}
 toast((undo?'已撤回':'已应用')+' · '+rows.length+' 张');done?.()
}
function undoRollLook(){
 if(styleSaving||!styleLast||styleLast.folder!==frameFolder(active()))return
 styleDraft={folder:styleLast.folder,look:styleLast.previous}
 saveStyle(null,true)
}

// Sample the 3D colour cube on the existing source texture while the 16-bit
// pipeline evaluates spatial effects, masks, scope readings and HDR gain.
let quickPipeline,quickDevice,quickCube,quickSampler,quickOptions
async function paintQuickLook(v){
 const gpu=device,frame=$('orig'),target=$('out')
 const currentFrame=()=>!!gpu&&gpu===device&&room==='edit'&&v.id===id&&ticket===v.colorPass&&seq<ticket&&renderedId===id&&overlay===-1&&!aiMode&&target===$('out')&&frame===$('orig')
 if(!currentFrame()||!frame._pixels||!target._pixels||!pipeline||gamutWarning)return
 try{
  if(quickDevice!==gpu){
   quickDevice=gpu
   quickOptions=gpu.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
   quickSampler=gpu.createSampler({minFilter:'linear',magFilter:'linear'})
   quickCube=gpu.createTexture({size:[25,25,25],dimension:'3d',format:'rgba16float',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING})
   const mod=gpu.createShaderModule({code:
    '@vertex fn vs(@builtin(vertex_index) n:u32)->@builtin(position) vec4f{let uv=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));return vec4f(uv[n],0,1);}'+
    '@group(0) @binding(0) var photo:texture_2d<u32>; @group(0) @binding(1) var lut:texture_3d<f32>; @group(0) @binding(2) var linearSampler:sampler; @group(0) @binding(3) var<uniform> options:vec4f;'+
    '@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{let raw=vec4f(textureLoad(photo,vec2i(p.xy),0))/65535.0;let coord=(raw.bgr*24.0+0.5)/25.0;let c=textureSampleLevel(lut,linearSampler,coord,0.0).rgb;'+
    'let linear=select(pow((c+0.055)/1.055,vec3f(2.4)),c/12.92,c<=vec3f(0.04045));'+
    'let value=linear*exp2(raw.a*4.0*options.x);let display=select(1.055*pow(value,vec3f(1.0/2.4))-0.055,12.92*value,value<=vec3f(0.0031308));return vec4f(display,1.0);}'})
   quickPipeline=gpu.createRenderPipelineAsync({layout:'auto',vertex:{module:mod,entryPoint:'vs'},fragment:{module:mod,entryPoint:'fs',targets:[{format:'rgba16float'}]}})
  }
  const [pipe,bytes]=await Promise.all([quickPipeline,fetch('/'+v.lut+'?t='+v.colorPass).then(r=>r.arrayBuffer())])
  if(!currentFrame()||bytes.byteLength!==125000)return
  const src=frame.getContext('webgpu')._frame
  if(!src||src.width!==target.width||src.height!==target.height)return
  gpu.queue.writeTexture({texture:quickCube},bytes,{bytesPerRow:200,rowsPerImage:25},[25,25,25])
  gpu.queue.writeBuffer(quickOptions,0,new Float32Array([extended&&d.hdr?(d.strength??100)/100:0,0,0,0]))
  const group=gpu.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:[{binding:0,resource:src.createView()},{binding:1,resource:quickCube.createView()},{binding:2,resource:quickSampler},{binding:3,resource:{buffer:quickOptions}}]})
  const encoder=gpu.createCommandEncoder()
  const pass=encoder.beginRenderPass({colorAttachments:[{view:target.getContext('webgpu').getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]})
  pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.draw(3);pass.end()
  gpu.queue.submit([encoder.finish()]);txt('perf','预览中')
 }catch{ /* The final renderer is already running. */ }
}

// Work only on frames visible in the grid or filmstrip. Replacements share a
// cache with the colour pipeline and never change full-resolution originals.
let proofTimer,proofBatch=0
const recordsById=new Map(),sampleNodes=new Map()
function trackTile(f,t,large){
 let nodes=sampleNodes.get(f.id)
 if(!nodes)sampleNodes.set(f.id,nodes={})
 nodes[large?'grid':'strip']=t
}
function scheduleStripLooks(delay=90){
 clearTimeout(proofTimer)
 proofTimer=setTimeout(()=>{
  if(!files.length||overview)return
  const recipes={},batch=++proofBatch
  for(const entry of visibleFrames(room==='roll'?'grid':'strip')){
   const f=recordsById.get(entry.key)
   if(!f?.thumb)continue
   const draft=!f.locked&&styleDraft?.folder===frameFolder(f)
   const look=draft?styleDraft.look:f.d.rollLook
   if(f._stamp===look&&f._padStamp===f.d.palette&&f._proof){
    showStripLook(f,f._proof);continue
   }
   if(!look&&!f.d.palette){f._proof='';f._stamp=null;f._padStamp=null;showStripLook(f,f.id+'-hd.jpg');continue}
   recipes[f.id]=f.d.palette?{...look,singlePalette:f.d.palette}:look
  }
  if(Object.keys(recipes).length)send({op:'stripLooks',batch,recipes})
 },delay)
}
function showStripLook(f,url){
 const nodes=sampleNodes.get(f.id)
 if(!nodes)return
 for(const tile of Object.values(nodes)){
  const im=tile.firstElementChild
  if(im.getAttribute('src')!=='/'+url)im.src='/'+url
 }
}
function acceptStripLook(v){
 if(v.stripBatch!==proofBatch)return
 const f=recordsById.get(v.stripFrame)
 if(!f)return
 f._stamp=styleDraft?.folder===frameFolder(f)?styleDraft.look:f.d.rollLook
 f._padStamp=f.d.palette;f._proof=v.url
 photosInMemory.delete(f.id);f.preload=null;showStripLook(f,v.url);queueWings()
}
