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
 texture:['冲印质感','Print finish',-1,()=>hasFinish(d.printFX)],
 detail:['细节与锐化','Sharpening',0,()=>!!d.sharp,5],
 cleanup:['降噪与质感','Noise & texture',0,()=>!!(d.noise||d.clarity||d.haze||d.texture||d.chromaNoise),2]
}
const processPresets=[
 ['标准修图','Standard','exposure white crop film palette mask detail texture'],
 ['胶片暗房','Film darkroom','crop exposure white film curve mask palette detail texture'],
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
 const order=Array.isArray(data.order)?[...new Set(data.order.filter(k=>Object.hasOwn(processSteps,k)))]:defaultSteps(preset)
 if(!order.length)order.push(...defaultSteps(preset))
 const plan={preset,order,marks:data.marks||{},optional:data.optional||{}}
 if(order.every(k=>stepOptional(plan,k)))plan.optional[order[0]]=false
 return f.plan=plan
}
function savePlan(plan){
 if(plan.order.every(k=>stepOptional(plan,k)))plan.optional={...plan.optional,[plan.order[0]]:false}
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
 const flow=flowState(plan),{next,n,required,bonus,b,complete}=flow
 const card=el('section','<div class="row processHead"><select aria-label="'+menuLang('选择流程','Choose workflow')+'">'+processPresets.map(([zh,en],i)=>'<option value="'+i+'" '+(i===preset?'selected':'')+'>'+menuLang(zh,en)+'</option>').join('')+'</select><small>'+n+' / '+required.length+'</small><button class="sub">'+(editing?menuLang('完成','Done'):menuLang('自定义','Customize'))+'</button></div><div class="flowPreview'+(complete?' complete':'')+'">'+flowRing(flow)+'<div><b>'+(next?menuLang('下一步','Next')+' · '+stepName(next):menuLang('流程完成','Complete'))+'</b><small>'+menuLang('必选','Required')+' '+n+' / '+required.length+(bonus.length?'　'+menuLang('可选','Optional')+' '+b+' / '+bonus.length:'')+'</small></div></div>')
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
   if(i>=0){
    const maybe=stepOptional(plan,k)
    const b=control(maybe?menuLang('可选','Optional'):menuLang('必选','Required'),menuLang('切换必选与可选','Toggle optional'),()=>{
     plan.optional={...plan.optional,[k]:!maybe};savePlan(plan)
    })
    b.className='requireStep';b.disabled=!maybe&&required.length===1
   }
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
   control('<span>'+name+'</span>'+(stepOptional(plan,k)?'<small>'+menuLang('可选','Optional')+'</small>':'')+ic('chevron-right'),name,()=>enterStep(k)).className='stepLink'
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
 if(target===-1){
  guide=null
  if(contactMode){contactMode=false;restoreSheet();syncMode()}
  $('printFinish').open=true;openLab()
  requestAnimationFrame(()=>$('printFinish').scrollIntoView({block:'nearest'}))
  return
 }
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
 syncFlowDock()
 const bar=$('processGuide')
 if(!guide||guide.key!==id||guide.panel!==panel){guide=null;bar.hidden=true;return}
 const {k}=guide,plan=photoPlan(),i=plan.order.indexOf(k)
 const next=plan.order.slice(i+1).find(v=>!stepOptional(plan,v)&&!stepDone(v,plan))||plan.order.slice(0,i).find(v=>!stepOptional(plan,v)&&!stepDone(v,plan))
 bar.hidden=false
 bar.innerHTML='<button>'+ic('arrow-left')+menuLang('流程','Workflow')+'</button><span class=cut>'+stepName(k)+'</span><button>'+(next?menuLang('下一步','Next'):menuLang('返回流程','Review'))+ic('chevron-right')+'</button>'
 bar.firstChild.onclick=()=>tab(4);bar.lastChild.onclick=()=>enterStep(next)
 bar.classList.toggle('complete',stepDone(k,plan))
}

const optionalDefaults=['range','curve','palette','mask','detail','cleanup','texture']
const stepOptional=(plan,k)=>plan.optional?.[k]??optionalDefaults.includes(k)
function flowState(plan=photoPlan()){
 const choices=plan.order.filter(k=>stepOptional(plan,k)),fixed=plan.order.filter(k=>!stepOptional(plan,k))
 const required=fixed.length?fixed:choices,bonus=fixed.length?choices:[]
 const done=k=>stepDone(k,plan),n=required.filter(done).length,b=bonus.filter(done).length
 const next=required.find(k=>!done(k)),complete=!next
 return {plan,done,required,bonus,next,n,b,complete}
}
function flowRing(state){
 const {required,bonus,done,complete,n}=state
 const arcs=(keys,r,width)=>keys.map((k,i)=>{
  const a=Math.PI*2/keys.length,offset=Math.min(.09,a*.13)
  const p=t=>[32+r*Math.sin(t),32-r*Math.cos(t)].map(v=>v.toFixed(2)).join(' ')
  const path='M'+p(i*a+offset)+' A'+r+' '+r+' 0 '+(a-2*offset>Math.PI?1:0)+' 1 '+p((i+1)*a-offset)
  return '<g stroke-width="'+width+'"><path class=unfilled d="'+path+'"/><path class="charged'+(done(k)?' lit':'')+'" data-arc="'+k+'" pathLength="100" d="'+path+'"/></g>'
 }).join('')
 return '<svg class="orbArt" fill="none" stroke-linecap="round" viewBox="0 0 64 64" aria-hidden="true">'+arcs(required,27,5)+arcs(bonus,20,2.4)+(complete?'<path class=orbCheck d="M22 32l7 7 14-15" stroke-width="4" stroke-linejoin="round" pathLength="100"/>':'<text x=32 y=38 text-anchor=middle>'+n+'</text>')+'</svg>'
}
let flowView=null
function syncFlowDock(){
 const dock=$('flowDock')
 if(!dock)return
 dock.hidden=!id||!active()||isBack
 if(dock.hidden)return
 const st=flowState(),{plan,required,bonus,n,b,done,complete,next}=st
 const sig=[id,required.join(','),bonus.join(','),plan.order.filter(done).join(','),stepName('white')].join('|')
 if(flowView?.sig===sig)return
 const prior=flowView?.id===id?flowView:null
 const filled=plan.order.filter(k=>done(k)&&prior?.order.includes(k)&&!prior?.lit.includes(k))
 const celebrate=!!prior&&!prior.complete&&complete&&filled.length>0
 flowView={sig,id,order:[...plan.order],lit:plan.order.filter(done),complete}
 const title=complete?menuLang('流程完成','Complete'):menuLang('流程','Workflow')+'  '+n+' / '+required.length
 const sub=complete?(bonus.length?menuLang('可选','Optional')+' '+b+' / '+bonus.length:menuLang('已完成全部步骤','All done')):stepName(next)
 $('flowOrb').innerHTML=flowRing(st)
 $('flowCaption').innerHTML='<b>'+title+'</b><small>'+sub+'</small>'
 dock.title=title+' · '+sub;dock.setAttribute('aria-label',dock.title)
 dock.classList.toggle('finished',complete)
 if(!reduced()&&room==='edit'&&filled.length){
  for(const key of filled)dock.querySelector('[data-arc="'+key+'"]')?.animate([{strokeDashoffset:100},{strokeDashoffset:0}],{duration:540*motionFactor(),easing:travelEase})
  $('flowOrb').animate([{transform:'scale(1)'},{transform:celebrate?'scale(1.32)':'scale(1.13)',filter:'drop-shadow(0 0 6px #ffc372)'},{transform:'scale(1)'}],{duration:(celebrate?960:620)*motionFactor(),easing:travelEase})
  if(celebrate){
   dock.querySelector('.orbCheck').animate([{strokeDashoffset:100},{strokeDashoffset:0}],{delay:160,duration:600*motionFactor(),fill:'backwards',easing:travelEase})
   dock.animate([{boxShadow:'0 0 0 0 #f3bb6700'},{boxShadow:'0 0 22px 2px #f3bb6740'},{boxShadow:'0 0 34px 5px #f3bb6700'}],{duration:1280*motionFactor(),easing:travelEase})
  }
 }
}
