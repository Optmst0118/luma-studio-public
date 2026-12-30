// Workflow metadata stays out of image settings, roll styles, copy/paste and export.
const processSteps={
 exposure:['曝光与明暗','Exposure',0,()=>!!(d.ev||d.shadow||d.high||d.mid||d.white||d.black||d.contrast),0],
 white:['白平衡','White balance',0,()=>!!(d.warm||d.tint),1],
 range:['HDR/RAW','HDR/RAW',5,()=>!!(d.rawRecovery!=null&&d.rawRecovery!==50||d.strength!=null&&d.strength!==100||d.compress||d.fill||d.synthetic||d.headroom)],
 crop:['裁切与构图','Crop & frame',3,()=>!!(d.crop||d.ratio||d.rotation||d.flip)],
 film:['胶片与滤镜','Film & filters',1,()=>!!(d.film||d.preset||d.match&&d.stats)],
 curve:['显影曲线','Develop curve',7,()=>Object.values(d.curves||{}).some(p=>p.some(([x,y])=>x!==y))],
 palette:['调色板','Palette',8,()=>!!d.palette],
 mask:['局部蒙版','Local masks',6,()=>!!d.masks?.length],
 texture:['颗粒与暗角','Grain & vignette',0,()=>!!(d.grain||d.vignette||d.fade||d.glow||d.palette?.grain),4],
 detail:['细节与锐化','Sharpening',0,()=>!!d.sharp,6],
 cleanup:['降噪与质感','Noise & texture',0,()=>!!(d.noise||d.clarity||d.haze||d.texture||d.chromaNoise),2]
}
const processPresets=[
 ['标准修图','Standard','exposure white crop film palette mask detail'],
 ['胶片暗房','Film darkroom','crop exposure white film curve mask palette texture detail'],
 ['快速调整','Quick edit','exposure white palette crop']
]
let guide=null,arrangingPhoto='',historyPhoto=''
const stepName=k=>menuLang(...processSteps[k].slice(0,2))
function defaultSteps(i){
 const steps=processPresets[i][2].split(' ')
 if(i!==2&&(isNegative(active())||d.hdr))steps.splice(steps.indexOf('white')+1,0,'range')
 return steps
}
function photoPlan(){
 const f=active()
 if(f.plan)return f.plan
 const data=stored('plan.'+id,{})
 const preset=processPresets[data.preset]?data.preset:0
 const order=data.order||defaultSteps(preset)
 return f.plan={preset,order,marks:data.marks||{}}
}
function savePlan(plan){
 active().plan=plan
 if(!isBack)storeLocal('plan.'+id,plan)
 showPanel()
}
function stepDone(k,plan){
 const value=processSteps[k][3]()
 const mark=plan.marks[k]
 return mark?.base===value?mark.done:value
}
function processPanel(a,history){
 const plan=photoPlan(),{order,preset}=plan,editing=arrangingPhoto===id
 const next=order.find(k=>!stepDone(k,plan)),n=order.filter(k=>stepDone(k,plan)).length
 const card=el('section','<div class="row processHead"><select aria-label="'+menuLang('选择流程','Choose workflow')+'">'+processPresets.map(([zh,en],i)=>'<option value="'+i+'" '+(i===preset?'selected':'')+'>'+menuLang(zh,en)+'</option>').join('')+'</select><small>'+n+' / '+order.length+'</small><button class="sub">'+(editing?menuLang('完成','Done'):menuLang('自定义','Customize'))+'</button></div><progress max="'+order.length+'" value="'+n+'"></progress>')
 card.className='panel processPanel'
 const select=card.querySelector('select')
 select.onchange=()=>{const i=+select.value;savePlan({preset:i,order:defaultSteps(i),marks:plan.marks})}
 card.querySelector('button').onclick=()=>{arrangingPhoto=editing?'':id;showPanel()}
 for(const k of editing?[...order,...Object.keys(processSteps).filter(k=>!order.includes(k))]:order){
  const i=order.indexOf(k),done=stepDone(k,plan),name=stepName(k)
  const row=el('div','')
  row.className='processStep'+(done?' complete':'')+(k===next&&!editing?' upcoming':'')
  row.dataset.step=k
  const control=(html,title,run)=>{
   const b=el('button',html);b.title=title;b.setAttribute('aria-label',title);b.onclick=run;row.append(b);return b
  }
  if(editing){
   control(ic(i<0?'plus':'x'),(i<0?menuLang('添加','Add'):menuLang('移除','Remove'))+' · '+name,()=>{
    if(i<0)order.push(k);else order.splice(i,1)
    savePlan(plan)
   }).disabled=i>=0&&order.length===1
   const label=el('span',name);row.append(label)
   if(i>=0)for(const dir of [-1,1]){
    control(ic(dir<0?'chevron-up':'chevron-down'),(dir<0?menuLang('上移','Move up'):menuLang('下移','Move down'))+' · '+name,()=>{
     order.splice(i,1);order.splice(i+dir,0,k);savePlan(plan)
    }).disabled=i+dir<0||i+dir>=order.length
   }
  }else{
   const mark=control(ic(done?'circle-check':'circle'),name,()=>{
    const base=processSteps[k][3]()
    if(done!==base)delete plan.marks[k]
    else plan.marks[k]={base,done:!done}
    savePlan(plan)
   })
   mark.setAttribute('role','checkbox');mark.setAttribute('aria-checked',String(done))
   control('<span>'+name+'</span>'+ic('chevron-right'),name,()=>enterStep(k)).className='stepLink'
  }
  card.append(row)
 }
 if(editing){
  const reset=el('button',menuLang('恢复默认流程','Restore workflow'))
  reset.className='sub wide';reset.onclick=()=>savePlan({preset,order:defaultSteps(preset),marks:{}})
  card.append(reset)
 }
 const log=el('details','<summary>'+menuLang('编辑记录与快照','Edits & snapshots')+'</summary>'+history)
 log.open=historyPhoto===id;log.ontoggle=()=>{if(log.isConnected)historyPhoto=log.open?id:''}
 a.append(card,log)
}
function enterStep(k){
 if(!k)return tab(4)
 const [,,target,,section]=processSteps[k]
 if(target===1)styleScope='photo'
 if(section!=null)opened.add(section)
 guide={key:id,k,panel:target}
 tab(target)
 if(section!=null){
  const group=$('inspector').querySelectorAll('details')[section]
  if(group){group.open=true;group.scrollIntoView({block:'start',behavior:'instant'})}
 }
}
function guideBar(){
 const bar=$('processGuide')
 if(!guide||guide.key!==id||guide.panel!==panel){guide=null;bar.hidden=true;return}
 const {k}=guide,plan=photoPlan(),i=plan.order.indexOf(k)
 const next=plan.order.slice(i+1).find(v=>!stepDone(v,plan))
 bar.hidden=false
 bar.innerHTML='<button>'+ic('arrow-left')+menuLang('流程','Workflow')+'</button><span class=cut>'+stepName(k)+'</span><button>'+(next?menuLang('下一步','Next'):menuLang('返回流程','Review'))+ic('chevron-right')+'</button>'
 bar.firstChild.onclick=()=>tab(4);bar.lastChild.onclick=()=>enterStep(next)
 bar.classList.toggle('complete',stepDone(k,plan))
}
