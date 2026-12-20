from photo import *
from neural import Neural
import hdr,displayinfo,naming,photoprint,sources
from scene import genkey
def pixels(a,gain,p):
 buf=np.empty((*a.shape[:2],4),np.uint16)
 buf[:,:,:3]=a
 if gain is None:buf[:,:,3]=0
 else:buf[:,:,3]=np.clip(gain*16383.75+.5,0,65535).astype(np.uint16)
 tmpfile=p.with_suffix('.part');buf.tofile(tmpfile);os.replace(tmpfile,p)
def source_gain(a,d,f,k,coords=None):
 aux=hdr.maps(f,k)
 if 'hdrgainmap' not in aux:return None
 opts={**d,'masks':[],'hdr':True,'synthetic':False,'strength':100,'fill':0,'compress':0}
 return hdr.finish(a.copy(),opts,aux,patch=coords)[1]
def meter(a):
 x=a[::max(1,len(a)//320),::max(1,a.shape[1]//450)]
 return [np.bincount((x[:,:,i]>>8).ravel(),minlength=256).tolist() for i in range(3)]
def cached_scene(k,d):
 if d.get('model',-1)<0:return None
 path=genkey(k,d)
 if not path.exists():return None
 return np.load(path,mmap_mode='r',allow_pickle=False)
def scene_mix(raw,z,d,coords=None):
 if coords:
  W,H,x,y,n=coords;gh,gw=z.shape[:2]
  z=z[int(y*gh/H):max(1+int(y*gh/H),round((y+n)*gh/H)),int(x*gw/W):max(1+int(x*gw/W),round((x+n)*gw/W))]
 if raw.shape!=z.shape:z=cv2.resize(z,(raw.shape[1],raw.shape[0]),interpolation=cv2.INTER_AREA if z.shape[0]>=raw.shape[0] else cv2.INTER_CUBIC)
 return blend(raw,z,d)
def stage_scene(k,d):
 a=geometry(full(k),d);path=genkey(k,d)
 if not path.exists():
  z=ai(a,{**d,'mix':100},k)
  if cancel.is_set():raise InterruptedError('取消')
  # Save only the raw inference so mix and color adjustments stay reversible.
  t=tmp/'generated.npy';np.save(t,z,allow_pickle=False);os.replace(t,path)
 return path

import traceback,queue,tempfile,uuid
from concurrent.futures import ThreadPoolExecutor
PID=str(os.getpid()); tmp=CACHE/('worker-'+PID);tmp.mkdir(exist_ok=True)
ml=Neural(tmp);thumbs=ThreadPoolExecutor(2)
cancel=threading.Event();busy=threading.Lock();printlock=threading.Lock()
def emit(**msg):
 with printlock:print(json.dumps(msg),flush=True)
def log(e):traceback.print_exc(file=sys.stderr);return str(e).splitlines()[0][:220] if str(e) else type(e).__name__
db=HOME/'library.json'
def load():
 try:return json.loads(db.read_text(encoding='utf8'))
 except Exception:return {}
state=load();paths={};cache={};decode_lock=threading.Lock();samples={};ref=None;lastfolder=''
returnpath=Path(sys.argv[2]) if len(sys.argv)>2 and sys.argv[1]=='--return' else None
default=HOME/'Output';default.mkdir(exist_ok=True)
destination=Path(state.get('dest',default))
receipts={}
def save(keys):
 if returnpath:return
 import msvcrt
 with (CACHE/'library.lock').open('a+b') as lock:
  lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_LOCK,1)
  try:
   merged=load()
   for key in keys:merged[key]=state[key]
   t=tmp/'library.tmp';t.write_text(json.dumps(merged),encoding='utf8');os.replace(t,db)
  finally:
   lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
def genid(k):
 return CACHE/(PID+'-'+k+'.jpg')
def thumbnail(k,f):
 p=CACHE/(k+'.jpg')
 try:
  if not p.exists():jpg(thumb(f),p,83)
  emit(thumb=k)
 except Exception:pass
def add(files,replace=False,start=None,origin=''):
 items=[]
 staged={}
 for f in files:
  try:
   f=Path(f).absolute()
   if f.suffix.lower()[1:] not in EXT or not f.is_file() or f.name.startswith('.'):continue
   k=ident(f)
   if k in paths and not start and not replace:continue
   staged[k]=f
   initial=state.get(k,{})
   if k not in state and f.suffix.lower() in ('.heic','.heif','.tiff','.tif') and '-hdr' in f.stem.lower():
    with f.open('rb') as reader:head=reader.read(65536)
    if b'nclx\x00\x0c\x00\x10' in head or b'Linear Display P3' in head:initial=dict(hdr=True,fill=0,compress=0)
   if k not in state and f.suffix.lower() in ('.jpg','.jpeg') and '-hdr' in f.stem.lower() and f.stat().st_size>0:
    with f.open('rb') as reader:head=reader.read(65536)
    if b'Item:Semantic="GainMap"' in head:initial=dict(hdr=True,fill=0,compress=0)
   items.append(dict(id=k,name=f.name,file=str(f),d=initial,snaps=state.get('snaps-'+k,[]),thumb=(CACHE/(k+'.jpg')).exists()))
  except OSError:continue
 if not items:emit(error='没有找到新的可读照片');return
 if replace:paths.clear()
 paths.update(staged)
 if not returnpath:
  state['last']=[str(f) for f in paths.values()];save(['last'])
 emit(items=items,replace=replace,origin=origin,folder=str(paths[items[0]['id']].parent),select=start or items[0]['id'])
 for i in items:
  if i['thumb']:continue
  thumbs.submit(thumbnail,i['id'],paths[i['id']])
def full(k):
 with decode_lock:return _full(k)
def _full(k):
 f=paths[k]
 if ident(f)!=k:raise ValueError('源文件已更改，请重新导入')
 if k not in cache:
  a=decode(f)
  cache.clear();cache[k]=a
  return a
 return cache[k]
def rect(a,d):
 h,w=a.shape[:2]
 n=128 if d.get('model')==5 else int(d.get('patch',384))
 x=max(0,min(w-n,int(d.get('px',.5)*w)-n//2));y=max(0,min(h-n,int(d.get('py',.5)*h)-n//2))
 return w,h,x,y,n
def region(a,d):
 w,h,x,y,n=rect(a,d)
 return a[y:y+n,x:x+n].copy()
def blend(a,b,d):
 k=d.get('mix',45)/100
 if a.shape!=b.shape:a=cv2.resize(a,(b.shape[1],b.shape[0]),interpolation=cv2.INTER_LANCZOS4)
 return cv2.addWeighted(a,1-k,b,k,0)
def aikey(k,d):
 return (k,*(d.get(x) for x in ('model','px','py','patch','rotation','flip','ratio','cx','cy','crop','steps','prompt','rsr','seed')))
requests=queue.Queue()
def previewloop():
 prev=None;big=None;original=None;bases={}
 while True:
  q=requests.get()
  while not requests.empty():q=requests.get()
  try:
   k=q['id'];d=q['d'];ticket=q['ticket'];t=time.monotonic()
   if k!=prev:
    f=paths[k];big=full(k);prev=k;original=small(big,2550)
    emit(info=k,w=big.shape[1],h=big.shape[0],exif=metadata(f),stats=stats(original),**hdr.info(f,k))
   scene=cached_scene(k,d)
   if q.get('detail'):
    if not requests.empty():continue
    geo=geometry(big,d);H,W=geo.shape[:2]
    n=min(max(int(q['n']),128),2048)
    x=min(max(0,int(q['x'])),max(W-n,0));y=min(max(0,int(q['y'])),max(H-n,0))
    coords=(W,H,x,y,n)
    raw_tile=geo[y:y+n,x:x+n].copy();del geo
    b=process(scene_mix(raw_tile,scene,d,coords) if scene is not None else raw_tile,d,patch=coords)
    b,gain=hdr.finish(b,d,hdr.maps(paths[k],k),q.get('overlay',-1),coords)
    if not requests.empty():continue
    bn=genid('tile-b'+str(q['detail']%3));an=genid('tile-a'+str(q['detail']%3))
    bn=bn.with_suffix('.pix');an=an.with_suffix('.pix')
    pixels(raw_tile,source_gain(raw_tile,d,paths[k],k,coords),bn);pixels(b,gain,an)
    emit(detail=q['detail'],ticket=ticket,id=k,w=b.shape[1],h=b.shape[0],before=bn.name,after=an.name,bounds=[x/W,y/H,b.shape[1]/W,b.shape[0]/H])
    continue
   if not requests.empty():continue
   fast=q.get('fast',False);patch=q.get('zoomAI',False);key=aikey(k,d)
   base=(k,key[5:11],fast,patch,key[:5] if patch else None)
   if base in bases:
    raw,before,baseline_version,coords=bases[base]
   else:
    coords=None
    if patch:
     geo=geometry(big,d);coords=rect(geo,d);raw=region(geo,d);del geo
    else:raw=small(geometry(original,d),820 if fast else 2140)
    if len(bases)>=4:bases.pop(next(iter(bases)))
    index=next(i for i in range(5) if genid('before'+str(i)).with_suffix('.pix') not in [b[1] for b in bases.values()])
    before=genid('before'+str(index))
    before=before.with_suffix('.pix');pixels(raw,source_gain(raw,d,paths[k],k,coords),before);baseline_version=ticket;bases[base]=raw,before,ticket,coords
   has=patch and key in samples
   if has:
    b=samples[key]
    if d.get('model') in (3,4) and not d.get('up'):b=cv2.resize(b,(raw.shape[1],raw.shape[0]),interpolation=cv2.INTER_AREA)
    a=blend(raw,b,d)
   elif not patch and scene is not None:a=scene_mix(raw,scene,d)
   else:a=raw
   b=process(a,d,fast,coords if patch and d.get("model",-1)<3 else None)
   histogram=[]
   b,gain=hdr.finish(b,d,hdr.maps(paths[k],k),q.get("overlay",-1),coords if patch else None,preview=lambda c:histogram.extend(meter(c)))
   if not fast and not requests.empty():continue
   after=genid('after'+str(ticket%5)).with_suffix('.pix');pixels(b,gain,after)
   emit(render=ticket,id=k,whole=scene is not None,hist=histogram or meter(b),peakEV=float(gain.max()) if gain is not None else 0,fast=fast,version=baseline_version,before=before.name,after=after.name,ai=has,w=b.shape[1],h=b.shape[0],ms=round(1000*(time.monotonic()-t)))
  except Exception as e:emit(error=log(e),bad=q.get('ticket'))
def ai(a,d,k,patch=False):
 model=int(d.get('model',-1))
 if model<0 or d.get('mix')==0:return a
 t=time.monotonic()
 def status(i,n):
  if i==1 or i==n or i%max(1,n//100)==0:emit(progress=i,total=n,seconds=round(time.monotonic()-t,1))
 if (patch and aikey(k,d) in samples):return samples[aikey(k,d)]
 emit(stage=('加载生成模型' if not ml.proc else '生成细节') if model==5 else 'GPU 推理')
 z=a
 if not patch and model==5:
  target=int(d.get('genSize',512))
  if target>0:z=small(a,target)
  if target==0 and d.get('up') and z.shape[0]*z.shape[1]>4200000:raise ValueError('4× 文件超过预算，请选原片分块 1×')
  if target==0 and not d.get('up'):d={**d,'_scale':1}
 if not patch and model in (3,4) and not d.get('up') and d.get('draft'):
  z=small(a, 2304 if model==4 else 5400)
 b=ml.run(z,{**d,'_reduce':not patch and model in (3,4) and not d.get('up')},status,cancel)
 if patch:
  if len(samples)>=12:samples.pop(next(iter(samples)))
  samples[aikey(k,d)]=b
  return b
 if not d.get('up') or model==5 and d.get('genSize',512):
  if a.shape!=b.shape:b=cv2.resize(b,(a.shape[1],a.shape[0]),interpolation=cv2.INTER_AREA if b.shape[0]>a.shape[0] else cv2.INTER_CUBIC)
 return blend(a,b,d)
def unique(dest,stem,suffix):
 f=dest/(stem+suffix);i=1
 while f.exists():
  f=dest/(stem+'-'+str(i)+suffix);i+=1
 return f
def describe_photo(k,f,smart):
 date=naming.capture(f)
 title='';fallback=False
 if smart:
  try:
   thumbpath=CACHE/(k+'.jpg')
   if not thumbpath.exists():jpg(thumb(f),thumbpath,88)
   if smart=='qwen':
    try:title=naming.scene_name(thumbpath)
    except Exception:fallback=True
   if not title:title=naming.quick_name(thumbpath)
  except Exception:pass
 return dict(date=date.strftime('%Y-%m-%d_%H%M%S') if date else '',title=title,fallback=fallback)

def name_preview(k,f,smart,request):
 emit(nameInfo=describe_photo(k,f,smart),request=request)

def prepare_layout(f,layout):
 cfg=dict(layout);note=dict(cfg.get('caption') or {})
 if note.get('autoDate'):
  capture=naming.capture(f)
  note['date']=capture.strftime('%Y.%m.%d') if capture else ''
 cfg['caption']=note
 return cfg

def caption_preview(q,f):
 import base64
 try:
  cfg=prepare_layout(f,q['layout'])
  i=cfg['paper'];stock=photoprint.STOCK[i]
  width=round(stock['size'][0]*300/25.4)
  height=round(stock['size'][1]*300/25.4)-round(5*300/25.4)-round(stock['window'][1]*300/25.4)
  im=photoprint.caption_strip(cfg['caption'],width,height,300)
  buf=BytesIO();im.save(buf,format='PNG')
  emit(inkPreview=base64.b64encode(buf.getvalue()).decode(),inkKey=q['key'],dateText=cfg['caption'].get('date',''))
 except Exception as e:emit(note='题字预览失败 · '+log(e))
def output(k,d,q,dest):
 f=paths[k];fmt=q['format'];back=q.get('back',False)
 if back:
  assert f==returnpath and f.suffix.lower()=='.tif' and '_LumaAI' in f.stem and fmt=='tif'
  dest=f.parent
 mode=q.get('naming','original') if not back else 'original'
 stem=f.stem
 if mode!='original':
  smart=mode if mode in ('smart','qwen') else False
  if naming.clean(q.get('customTitle','')):smart=False
  if smart:emit(stage='本机识别场景 · 首次加载可能较慢')
  if smart:
   task=thumbs.submit(describe_photo,k,f,smart)
   while not task.done():
    if cancel.wait(.1):task.cancel();raise InterruptedError()
   info=task.result()
  else:info=describe_photo(k,f,False)
  if info['fallback']:emit(note='Qwen 暂不可用，改用快速识别',fallback=True)
  if smart and not info['title']:emit(note='场景识别不可用，已保留原名',fallback=True)
  custom=naming.clean(q.get('customTitle',''))
  stem='_'.join(filter(None,[info['date'],custom or info['title'] or f.stem]))
  if cancel.is_set():raise InterruptedError()
 if fmt=='copy':
  path=unique(dest,stem,f.suffix)
  tmp=dest/('.luma-'+uuid.uuid4().hex+'.tmp')
  try:
   with f.open('rb') as src,tmp.open('xb') as dst:
    while buf:=src.read(1048576):
     if cancel.is_set():raise InterruptedError()
     dst.write(buf)
   tmp.rename(path)
  finally:tmp.unlink(missing_ok=True)
  return path
 emit(stage='解码与构图',phase=1)
 a=geometry(full(k),d)
 if q.get('send'):pass
 else:
  scene=cached_scene(k,d)
  if scene is not None and d.get('mix',45)>0:
   a=blend(a,scene,d) if d.get('up') else scene_mix(a,scene,d)
  else:a=ai(a,d,k)
 if cancel.is_set():raise InterruptedError('已取消')
 emit(stage='全分辨率调色',phase=2)
 a=process(a,d);a=small(a,int(q.get('limit',0)))
 if fmt in ['hdr','linear','pq'] and not d.get('hdr'):raise ValueError('请先启用 HDR')
 a,gain=hdr.finish(a,d,hdr.maps(f,k))
 suffix={'print':'jpg','spng':'png','spng16':'png','stif':'tif','p3jpg':'jpg','hdr':'jpg','linear':'tif','pq':'heic'}.get(fmt,fmt)
 path=unique(dest,stem+('-Print' if fmt=='print' else '-HDR' if fmt in ('linear','hdr','pq') else '-Luma'),'.'+suffix)
 tmpfile=dest/('.luma-'+uuid.uuid4().hex+'.'+suffix)
 try:
  emit(stage='色彩转换与编码',phase=3)
  date=naming.capture(f) if q.get('capture') else None
  tags=b''
  if q.get('exif') and fmt in ('hdr','jpg','p3jpg'):
   try:tags=camera_data(f,fmt!='jpg')
   except Exception:pass
   if not tags:emit(note=f.name+' 没有可移植的拍摄参数')
  if date:
   dt=date.strftime('%Y:%m:%d %H:%M:%S')
   if not tags:
    ex=Image.Exif();ex[306]=dt;ex[34665]={36867:dt,36868:dt};tags=ex.tobytes()
  if fmt=='print':
   layout=prepare_layout(f,q['layout'])
   if layout.get('autoOrientation'):layout['landscape']=a.shape[1]>a.shape[0]
   photoprint.save_page(convert(a,P3,SRGB.tobytes()),tmpfile,layout,SRGB.tobytes(),tags)
  elif fmt in ("hdr","linear","pq"):hdr.save_hdr(a,gain,tmpfile,fmt,int(q.get("quality",96)),tags,date)
  else:write(a,tmpfile,fmt,int(q.get('quality',95)),tags,date)
  if cancel.is_set():raise InterruptedError('已取消')
  if back:
   if ident(f)!=k:raise ValueError('回传副本已被修改')
   os.replace(tmpfile,f);path=f
  else:
   if date:
    stamp=date.timestamp();os.utime(tmpfile,(stamp,stamp))
   tmpfile.rename(path)
 finally:tmpfile.unlink(missing_ok=True)
 return path
def contacts(q,dest):
 cfg=q['layout'];n=int(cfg['perPage']);batch=q['batch']
 if n not in (6,12):raise ValueError('无效的印样规格')
 total=math.ceil(len(batch)/n)
 t=time.monotonic()
 for offset in range(0,len(batch),n):
  page=1+offset//n
  emit(index=page,count=total,stage='合成接触印样')
  part=batch[offset:offset+n]
  def frame(item,size):
   if cancel.is_set():raise InterruptedError()
   k=item['id'];d=item['d']
   raw=small(geometry(full(k),d),size)
   scene=cached_scene(k,d)
   if scene is not None and d.get('mix',45)>0:raw=scene_mix(raw,scene,d)
   b=process(raw,d)
   a,_=hdr.finish(b,d,hdr.maps(paths[k],k))
   emit(progress=part.index(item)+1,total=len(part),seconds=round(time.monotonic()-t,1),contact=True)
   return Image.fromarray(cv2.convertScaleAbs(convert(a,P3,SRGB.tobytes()),alpha=1/257))
  temp=dest/('.luma-'+uuid.uuid4().hex+'.jpg')
  try:
   photoprint.contact_page(part,cfg,frame,temp,SRGB.tobytes(),page)
   if cancel.is_set():break
   out=unique(dest,'Luma-Contact-%02d'%page,'.jpg')
   temp.rename(out)
   receipts[str(out)]=out
   emit(saved=part[0]['id'],path=str(out),printable=True)
  except InterruptedError:break
  except Exception as e:emit(failed=part[0]['id'],reason=log(e))
  finally:temp.unlink(missing_ok=True)

def run(q):
 dest=destination
 try:
  op=q['op'];k=q.get('id');d=q.get('d',{})
  if op=='scene':
   t=time.monotonic();path=stage_scene(k,d)
   emit(scene=k,elapsed=round(time.monotonic()-t,2),signature=q['signature'])
  elif op=='patch':
   a=region(geometry(full(k),d),d);t=time.monotonic()
   ai(a,d,k,True);emit(ready=k,elapsed=round(time.monotonic()-t,2))
  elif op=='match':
   f=Path(q['paths'][0]);emit(matched=k,reference=f.name,stats=[stats(full(k)),stats(decode(f))])
  elif op=='rr':
   f=paths[k]
   if q.get('edited'):
    emit(stage='准备 16 位调色副本');f=output(k,d,dict(format='tif',send=True),dest)
   session=HOME/'Roundtrip';session.mkdir(exist_ok=True)
   out=unique(session,f.stem+'-Develop','.tif')
   subprocess.Popen([str(RR),'--edit',str(f),'--output',str(out),'--format','tiff'],cwd=RR.parent)
   emit(note='在 RapidRAW 中完成后保存，结果会自动加入胶片栏')
   def monitor():
    for _ in range(7200):
     time.sleep(1)
     if out.exists() and out.stat().st_size:
      n=out.stat().st_size;time.sleep(1)
      if out.stat().st_size==n:incoming.put(dict(op='returned',paths=[str(out)]));return
   threading.Thread(target=monitor,daemon=True).start()
  elif q.get('format')=='contacts':contacts(q,dest)
  else:
   for i,item in enumerate(q['batch']):
    if cancel.is_set():break
    k=item['id'];emit(job=k,index=i+1,count=len(q['batch']),stage='读取 '+paths[k].name)
    try:
     if not dest.is_dir():raise ValueError('输出文件夹不可用，请重新选择保存位置')
     out=output(k,item['d'],{**q,'layout':item.get('layout',q.get('layout'))},dest)
     receipts[str(out)]=out
     emit(saved=k,path=str(out),back=q.get('back',False),printable=q.get('format')=='print')
    except InterruptedError:break
    except Exception as e:emit(failed=k,reason=log(e))
 except Exception as e:emit(error=log(e))
 finally:busy.release();emit(done=True,cancelled=cancel.is_set())
def looks(q):
 try:
  k=q['id']
  src=small(full(k),260);urls=[]
  for i,p in enumerate(q['presets']):
   dest=CACHE/(k+'-film2-'+str(i)+'.jpg')
   if not dest.exists():jpg(convert(process(src,p,True),P3,SRGB.tobytes()),dest)
   urls.append(dest.name)
  emit(looks=k,urls=urls)
 except Exception as e:emit(error=log(e))
def handle(q):
 global destination
 op=q['op']
 if op=='quit':
  if busy.locked():
   cancel.set()
   def finish_close():
    with busy:incoming.put(dict(op='quit'))
   threading.Thread(target=finish_close,daemon=True).start()
   emit(note='等待当前分块安全结束')
   return
  for primitive in CACHE.glob(PID+'-*.pix'):
   try:primitive.unlink()
   except OSError:pass
  emit(quit=True)
 elif op=='saveSet':
  state.update(q['edits']);save(q['edits']);emit(savedSet=True)
 elif op=='snap':
  key='snaps-'+q['id']
  state[key]=q['snaps'][-12:];save([key]);emit(note='已保存本地快照')
 elif op=='display':emit(screens=displayinfo.outputs())
 elif op=='diagnostic':
  (HOME/'validation'/'graphics.json').write_text(json.dumps(q.get('info',{}),ensure_ascii=False),'utf8')
 elif op=='init':
  emit(screens=displayinfo.outputs())
  emit(init=True,dest=str(destination),back=bool(returnpath),films=[p.stem for p in FILM])
  if returnpath:add([returnpath],True)
  elif len(sys.argv)>1 and Path(sys.argv[1]).is_file():add([sys.argv[1]],True)
  else:
   ff=[Path(p) for p in state.get('last',[]) if Path(p).is_file()]
   if ff:add(ff,True)
 elif op in ('files','returned'):
  if len(q['paths'])==1 and ident(q['paths'][0]) in paths:emit(select=ident(q['paths'][0]))
  else:add(q['paths'],start=ident(q['paths'][0]))
 elif op=='folder':
  if busy.locked():emit(note='待当前任务结束再切换文件夹');return
  p=Path(q['paths'][0]);files=sorted(p.rglob('*') if q.get('deep') else p.iterdir())
  if any(f.suffix.lower()[1:] in EXT and f.is_file() for f in files):add(files,True)
  else:emit(error='此目录没有可用照片')
 elif op=='inkPreview':fast_ui.submit(caption_preview,q,paths[q['id']])
 elif op=='sources':fast_ui.submit(sources.roots,emit)
 elif op=='browse':fast_ui.submit(sources.list_folder,q,EXT,emit)
 elif op=='loadDirectory':
  if busy.locked():emit(scanFailed='请先等待当前任务完成');return
  fast_ui.submit(sources.scan,q,EXT,incoming,emit)
 elif op=='scanned':
  if busy.locked():emit(note='处理任务进行中，请稍后导入');return
  add(q['files'],True,origin=q['origin'])
 elif op=='looks':thumbs.submit(looks,q)
 elif op=='edit':state.update(q['edits']);save(q['edits'])
 elif op=='namePreview':
  k=q['id'];thumbs.submit(name_preview,k,paths[k],q.get('smart'),q['request'])
 elif op=='destination':
  destination=Path(q['paths'][0]);state['dest']=str(destination);save(['dest']);emit(dest=str(destination))
 elif op=='printPage':
  path=receipts.get(q.get('file'))
  if path is None or not path.is_file() or path.suffix.lower()!='.jpg':raise ValueError('请先生成冲印文件')
  subprocess.Popen([str(HOME/'PhotoPrint.exe'),str(path)],cwd=HOME)
 elif op=='reveal':
  if q.get('file'):
   path=receipts.get(q['file'])
   if path is None or not path.parent.is_dir():raise ValueError('导出位置已不可用')
   if path.exists():subprocess.Popen(['explorer.exe','/select,',str(path)])
   else:os.startfile(str(path.parent))
  else:os.startfile(str(destination))
 elif op=='defaultDest':
  default.mkdir(exist_ok=True)
  handle(dict(op='destination',paths=[str(default)]))
 elif op=='library':
  args=[str(RR)];k=q.get('id')
  if k in paths:args.append(str(paths[k]))
  subprocess.Popen(args,cwd=RR.parent)
 elif op=='preview':requests.put(q)
 elif op=='cancel':cancel.set()
 elif op in ('patch','scene','export','reference','rr'):
  if not busy.acquire(blocking=False):emit(note='上一项任务仍在运行');return
  cancel.clear();emit(stage='准备处理',started=True)
  if op=='reference':q['op']='match'
  threading.Thread(target=run,args=(q,),daemon=True).start()
def idle():
 while True:
  time.sleep(10)
  if time.monotonic()-ml.last>180 and (ml.proc or ml.model) and not busy.locked():
   with ml.lock:ml.release()
fast_ui=ThreadPoolExecutor(3)
incoming=queue.Queue()
def read():
 for s in sys.stdin:
  try:incoming.put(json.loads(s))
  except ValueError:pass
 incoming.put(None)
if __name__=='__main__':
 for fn in [previewloop,idle,read]:threading.Thread(target=fn,daemon=True).start()
 while (q:=incoming.get()) is not None:
  try:handle(q)
  except Exception as e:emit(error=log(e))
