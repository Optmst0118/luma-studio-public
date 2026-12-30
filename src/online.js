let aiTab='device',serviceKeys={},serviceModels={},cloudTicket='',cloudMode='edit',cloudPrompt='',cloudLayer=0,netMessage='',cloudOutput=''
const serviceLabel=()=> $('provider').value==='google'?'Google Gemini':'OpenAI'
function initOnline(){
 $('provider').onchange=()=>{txt('secretFeedback','');$('apiSecret').value='';selectService()}
 $('onlineModel').onchange=()=>storeLocal('model.'+$('provider').value,$('onlineModel').value)
 $('cloudReview').oncancel=e=>{e.preventDefault();dropCloud()}
 $('apiSecret').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();editSecret(false)}}
 selectService()
}
function selectService(){
 const p=$('provider').value,models=serviceModels[p]||[],current=stored('model.'+p)
 $('onlineModel').replaceChildren(...models.map(m=>new Option(m,m)))
 if(models.includes(current))$('onlineModel').value=current
 txt('hostLabel',p==='openai'?'api.openai.com':'generativelanguage.googleapis.com')
 txt('credentialState',serviceKeys[p]==='env'?'环境变量':serviceKeys[p]?'已保存':'未配置')
 $('removeSecret').disabled=serviceKeys[p]!=='saved'
 $('saveSecret').disabled=false
}
function editSecret(remove){
 const service=$('provider').value
 if(remove)return confirmEdit('移除本机密钥',serviceLabel(),'移除',()=>send({op:'connections',service,remove:true}))
 const key=$('apiSecret').value.trim()
 if(!key)return txt('secretFeedback','请填写 API 密钥')
 $('apiSecret').value='';$('saveSecret').disabled=true
 send({op:'connections',service,key})
}
function openTextStudio(){
 $('albumSources').close()
 drawOnline($('textForm'),true)
 showAction($('textStudio'),false)
}
function changeAITab(target){
 if(target===aiTab)return
 if(aiMode)fullView()
 aiTab=target;showPanel();draw();glide($('inspector'))
}
function drawOnline(host,textOnly){
 if(!host)return
 const p=$('provider').value,model=$('onlineModel').value,mode=textOnly?'text':cloudMode
 const masks=(d.masks||[]).map((m,i)=>[i,m]).filter(([,m])=>!m.disabled)
 if(!masks.some(([i])=>i===cloudLayer))cloudLayer=masks[0]?.[0]??0
 const isMask=mode==='mask',configured=!!serviceKeys[p],available=!isMask||masks.length&&p==='openai'
 const prompt=mode==='text'?'描述想要生成的画面':'描述要保留和修改的内容'
 host.innerHTML='<button class=netService onclick="openPreferences(&quot;cloud&quot;)"><span translate=no>'+serviceLabel()+'<small>'+esc(model)+'</small></span>'+ic('sliders-horizontal')+'</button>'+
 (textOnly?'':'<div class="seg netMode">'+[['edit','整图编辑'],['mask','蒙版编辑'],['text','文字生图']].map(([key,title])=>'<button data-op="'+key+'" class="'+(key===mode?'on':'')+'">'+title+'</button>').join('')+'</div>')+
 (isMask?(p!=='openai'?'<button class="sub wide" onclick="openPreferences(&quot;cloud&quot;)">局部编辑需要 OpenAI</button>':masks.length?'<select class=wide aria-label="蒙版" onchange="cloudLayer=+this.value">'+masks.map(([i,m])=>'<option value="'+i+'" '+(i===cloudLayer?'selected':'')+'>'+(i+1)+' · '+esc(masknames[m.type])+'</option>').join('')+'</select>':'<button class="sub wide" onclick="tab(6)">绘制蒙版</button>'):'')+
 '<textarea rows=5 maxlength=4000 spellcheck=false placeholder="'+prompt+'"></textarea>'+
 '<button class="primary wide netGo">'+(configured?mode==='text'?'生成新照片':'预览编辑结果':'配置 AI 服务')+'</button>'+
 '<div class=netFeedback role=status></div>'+
 (cloudOutput?'<button class="sub wide" onclick="send({op:&quot;reveal&quot;,file:cloudOutput})">查看成片</button>':'')
 const input=host.querySelector('textarea');input.setAttribute('aria-label',prompt)
 input.value=cloudPrompt;input.oninput=()=>cloudPrompt=input.value
 host.querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>{cloudMode=b.dataset.op;drawOnline(host,false)})
 const go=host.querySelector('.netGo')
 go.dataset.unavailable=configured&&!available?'yes':'no';go.disabled=go.dataset.unavailable==='yes'||busy
 go.onclick=()=>configured?submitOnline(mode):openPreferences('cloud')
 host.querySelector('.netFeedback').textContent=netMessage
}
function submitOnline(mode){
 if(busy||isBack)return
 if(mode!=='text'&&!id)return toast('请先选片')
 if(!cloudPrompt.trim())return onlineStatus('请填写编辑指令')
 const provider=$('provider').value,model=$('onlineModel').value,limit=+$('cloudLimit').value
 const context=mode==='text'?'仅发送文字指令，不发送照片。':
  '发送当前照片的整幅 SDR 副本，长边不超过 '+limit+' px，不含 EXIF 和定位。'+(mode==='mask'?'同时发送选区蒙版。':'')
 const request={op:'cloudRun',service:provider,model,mode,limit,prompt:cloudPrompt.trim(),mask:cloudLayer,confirmed:true,...(mode==='text'?{}:current())}
 confirmEdit('发送到 '+serviceLabel()+'？',model+'\n'+context+'\n服务商可能按次计费。结果将先预览，原片不变。','确认发送',()=>{
  if(busy)return
  $('textStudio').close();$('textForm').replaceChildren()
  job='online';busy=true;cloudOutput='';renderClock=performance.now()
  onlineStatus('准备图像');$('stop').hidden=false
  send(request)
 })
}
function onlineStatus(msg){
 netMessage=msg
 for(const n of document.querySelectorAll('.netFeedback'))n.textContent=msg
 for(const b of document.querySelectorAll('.netGo'))b.disabled=busy||b.dataset.unavailable==='yes'
 txt('message',msg||'就绪')
}
function releaseOnline(){
 if(job==='online'){busy=false;job='';$('stop').hidden=true}
}
function receiveOnline(v){
 if(v.connections){
  serviceKeys=v.connections;serviceModels=v.models;selectService()
  if($('textStudio').open)drawOnline($('textForm'),true)
  if(v.updated)txt('secretFeedback','设置已更新')
  if($('netForm'))drawOnline($('netForm'),false)
  return true
 }
 if(v.connectionError){$('saveSecret').disabled=false;txt('secretFeedback',v.connectionError);return true}
 if(v.cloudStatus){onlineStatus(v.cloudStatus);return true}
 if(v.cloudError){releaseOnline();onlineStatus(v.cloudError);toast(v.cloudError);return true}
 if(v.cloudReady){
  releaseOnline();onlineStatus('');cloudTicket=v.cloudReady
  const prefix='data:image/jpeg;base64,'
  $('netBefore').hidden=$('cloudBlend').hidden=!v.before
  if(v.before)$('netBefore').src=prefix+v.before
  $('netAfter').src=prefix+v.after
  $('cloudLayers').style.aspectRatio=v.size.join(' / ')
  $('cloudLayers').style.width='min(80vw, '+(v.size[0]/v.size[1]*59)+'vh)'
  txt('cloudSize',v.size.join(' × ')+' px · PNG · sRGB')
  txt('cloudSavePath',dest);$('cloudSave').disabled=false;$('cloudMix').value=100;cloudOpacity()
  showAction($('cloudReview'),false);return true
 }
 if(v.cloudSaved){
  cloudTicket='';cloudOutput=v.cloudSaved;dropCloud()
  completed=[cloudOutput];$('reopen').hidden=false
  if($('netForm'))drawOnline($('netForm'),false)
  onlineStatus('已保存');record('已写入  '+cloudOutput)
  confirmEdit('已保存新照片',cloudOutput,'打开所在文件夹',()=>send({op:'reveal',file:cloudOutput}),'继续调整',()=>resolveChanges(()=>{aiTab='device';panel=0;send({op:'continueCloud',file:cloudOutput})}))
  return true
 }
 if(v.cloudSaveError){txt('cloudSavePath',v.cloudSaveError);$('cloudSave').disabled=false;return true}
 return false
}
function cloudOpacity(){
 const n=$('cloudMix').value
 $('netAfter').style.opacity=n/100;txt('cloudPct',n+'%')
}
function keepCloud(){
 if(!cloudTicket)return
 $('cloudSave').disabled=true;send({op:'cloudSave',token:cloudTicket,mix:+$('cloudMix').value})
}
function dropCloud(){
 if($('cloudSave').disabled&&cloudTicket)return
 if(cloudTicket)send({op:'cloudDrop'})
 cloudTicket='';$('cloudReview').close()
 $('netBefore').removeAttribute('src');$('netAfter').removeAttribute('src')
}
