function signature(){return JSON.stringify([id,d.model,d.rotation,d.flip,d.ratio,d.cx,d.cy,d.crop,d.steps,d.prompt,d.genSize,d.up,d.draft,d.seed])}
function patchSignature(){return JSON.stringify([signature(),d.px,d.py,d.patch])}
function progressLabel(){
 if(busy&&job==='online'){
  const status=netMessage+' · '+Math.floor((performance.now()-renderClock)/1000)+' 秒'
  txt('message',status)
  if($('netForm'))$('netForm').querySelector('.netFeedback').textContent=status
  return
 }
 if(!$('aiStatus')||!busy||!['patch','scene'].includes(job))return
 const elapsed=Math.floor((performance.now()-renderClock)/1000)
 txt('aiStatus',(job==='scene'?'生成整张':'局部试算')+' · '+elapsed+' 秒')
}
function aiPanel(a){
 let m=d.model??-1,G=m===5
 const nav=isBack?'':'<div class="seg aiTabs">'+[['device','本机处理'],['online','在线创作']].map(([key,title])=>'<button class="'+(aiTab===key?'on':'')+'" onclick="changeAITab(&quot;'+key+'&quot;)">'+ic(key==='device'?'monitor':'cloud')+title+'</button>').join('')+'</div>'
 if(aiTab==='online'&&!isBack){
  a.innerHTML=nav+'<div class="panel aiPro" id=netForm></div>'
  drawOnline($('netForm'),false);return
 }
 const card=([n,v,s,tip],i)=>'<button title="'+tip+'" aria-pressed="'+(m===i)+'" class="'+(m===i?'on':'')+'" onclick="choose('+i+')"><img alt="" src="/demo'+i+'.jpg"><span>'+n+'<small>'+v+(i===3||i===4?' · '+s:'')+'</small></span></button>'
 const tiles=models.map(card)
 const deck='<div class=modelGrid>'+tiles.slice(0,4).join('')+'</div><h4>放大与重建</h4><div class=modelGrid>'+tiles.slice(4).join('')+'</div>'
 const picked=m<0?'':'<button class=modelPick aria-expanded=false onclick="toggleModels(this)"><img alt="" src="/demo'+m+'.jpg"><span>'+models[m][0]+'<small>'+models[m][1]+'</small></span>'+ic('chevron-down')+'</button>'
 a.innerHTML=nav+'<div class="panel aiPro">'+
 (m<0?'<div class=row><b>修复细节</b></div>'+deck:'<div class=row>'+picked+'<button class=sub onclick="off()">关闭 AI</button></div><div hidden id=allModels>'+deck+'</div><div class=row><small id=aiStatus></small></div><p class=modelHint>'+models[m][3]+'</p>'+
 (G?'<div class=row>全图精度<select onchange="option(&quot;genSize&quot;,+this.value)">'+[[512,'快速 · 长边 512'],[1024,'精细 · 长边 1024'],[0,'原片分块 · 1×'],[-1,'小图放大 · 4×']].map(([v,t])=>'<option value="'+v+'" '+(v===(d.up?-1:d.genSize??512)?'selected':'')+'>'+t+'</option>').join('')+'</select></div><div class=row>采样步数<select onchange="option(&quot;steps&quot;,+this.value)"><option value=6>6 步</option><option value=20 '+(d.steps===20?'selected':'')+'>20 步</option></select></div><input class=wide type=text value="'+esc(d.prompt)+'" placeholder="描述希望生成的质感（可选）" onchange="option(&quot;prompt&quot;,this.value)">':m>=3?'<div class=row>输出方式<select onchange="option(&quot;size&quot;,+this.value)"><option value=0>原片分块 · 1×</option><option value=2 '+(d.draft?'selected':'')+'>快速缩图 · 1×</option><option value=1 '+(d.up?'selected':'')+'>放大 '+models[m][2]+'</option></select></div>':'')+
 slider(['mix','混合强度',0,100,1,40])+
 '<div class=aiActions><button class=sub onclick="testPatch()">试算选区</button><button class=primary id=sceneAction onclick="generateScene()">生成整张</button></div><button class="wide sub" id=returnFull onclick="selectArea()">返回全图</button><button id=reroll class="wide sub" onclick="generateScene(true)">重新生成 · 换一个版本</button><div id=aiInfo class=hint></div>')+'</div>'
 updateAI()
}
function toggleModels(button){
 const deck=$('allModels')
 deck.hidden=!deck.hidden
 button.setAttribute('aria-expanded',String(!deck.hidden))
 if(!deck.hidden)glide(deck)
}
function updateAI(){
 if(!$('aiInfo'))return
 $('returnFull').hidden=!aiMode
 txt('aiStatus',aiMode?'局部':whole?'整张已就绪':'待生成')
 const [w0,h0]=outputSize(),G=d.model===5
 $('reroll').hidden=!(whole&&G&&!aiMode)
 $('sceneAction').textContent=whole?'查看整张对比':'生成整张'
 $('returnFull').hidden=!aiMode&&!whole
 $('returnFull').textContent=aiMode?'返回全图':'重新选取局部'
 const label=aiMode?'当前仅预览选区':whole?'整张结果 · 可调整混合强度':'白框仅用于局部试算'
 txt('aiInfo',label+'　'+w0+' × '+h0+(G?(d.genSize?' · 全图缩小生成后融合，可能改变纹理。':' · 原片逐块生成，可能需要较长时间。'):d.draft?' · 快速缩图可能损失细节。':''))
}
function option(k,v){
 fullView();whole=false
 update('模型设置',k==='genSize'?{genSize:Math.max(0,v),up:v===-1}:k==='size'?{up:v===1,draft:v===2}:{[k]:v})
}
function off(){whole=false;fullView();update('关闭 AI',{model:-1,up:false})}
function choose(i){
 if(busy)return toast('请先完成或取消当前任务')
 resetView=true;aiMode=split=whole=false
 update(models[i][0],{model:i,mix:[32,42,42,36,42,24][i],up:false,draft:false,genSize:512})
 $('inspector').scrollTop=0;glide($('inspector'))
}
function selectArea(){fullView();split=false;pickRegion=true;resetView=true;fit();toast('拖动白框后点试算选区')}
function generateScene(fresh=false){
 pickRegion=false
 if(whole&&!fresh){fullView();split=true;divider=.5;resetView=true;render();return}
 if(busy)return toast('当前任务仍在运行')
 if((d.mix??45)===0)return toast('请将混合强度调至 0 以上')
 const [w,h]=outputSize(false),gen=d.model===5,limit=gen?d.genSize:d.draft?(d.model===4?2304:5400):0
 if(d.up&&w*h*(gen||d.model===4?16:4)> (gen?67200000:170000000))return toast('放大后超过内存预算，请改选原片分块 1×')
 const [W,H]=outputSize(),ratio=limit?Math.min(1,limit/Math.max(w,h)):1
 const tileSize=[320,320,320,448,128,144][d.model],count=Math.ceil(w*ratio/tileSize)*Math.ceil(h*ratio/tileSize)
 confirmEdit('生成整张照片',models[d.model][1]+'  ·  '+Math.round(w*ratio)+' × '+Math.round(h*ratio)+' 输入  →  '+W+' × '+H+' 输出\n'+(whole&&!fresh?'复用已生成的结果。':('预计 '+count+' 块'+(count>100?'，耗时较长，可取消。':'。')))+(gen?'生成会改变部分真实细节。':'')+'\n完成后可对比、应用或取消。','开始生成',()=>{
  if(fresh){commit('重新生成');d.seed=1+Math.floor(Math.random()*1000000000);whole=false;save()}
  job='scene';busy=true;renderClock=performance.now();aiMode=false;resetView=true;split=false;render()
  send({op:'scene',signature:signature(),...current()});$('stop').hidden=false
  txt('flash','生成整张照片…');txt('message','正在准备整张照片')
 })
}
