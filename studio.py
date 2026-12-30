from photo import *
from neural import Neural
import palette,rawdev,darkroom,capturemeta
import hdr,displayinfo,naming,photoprint,sources,rolls,remote_edit
from scene import genkey
# Only the preview thread owns these mappings. A new random name per frame
# prevents a delayed WebView read from seeing a newer exposure in the same slot.
import mmap,secrets
preview_maps={}
def pixels(a,gain,p,shared=False):
 mapping=None
 if shared and os.name=='nt':
  name=p.stem+'-ram-'+secrets.token_hex(10)+'-'+str(a.shape[0]*a.shape[1]*8)+'.pix'
  try:
   mapping=mmap.mmap(-1,a.shape[0]*a.shape[1]*8,tagname='Local\\Luma-'+name)
  except (OSError,ValueError,MemoryError):pass
 buf=np.ndarray((*a.shape[:2],4),np.uint16,buffer=mapping)
 cv2.cvtColor(a,cv2.COLOR_RGB2RGBA,dst=buf)
 plane=cv2.multiply(gain,16383.75,dtype=cv2.CV_16U) if gain is not None else np.zeros(a.shape[:2],np.uint16)
 cv2.insertChannel(plane,buf,3)
 if mapping is not None:
  preview_maps[p.name]=mapping
  return name
 tmpfile=p.with_suffix('.part');buf.tofile(tmpfile);os.replace(tmpfile,p);return p.name
def write_source(a,d,f,k,path,coords=None,shared=False):
 if k in rawdev.calibration:
  rgb,gain=rawdev.develop(a,k,{})
  return pixels(rgb,gain,path,shared)
 return pixels(a,source_gain(a,d,f,k,coords),path,shared)

def source_gain(a,d,f,k,coords=None):
 aux=hdr.maps(f,k)
 if 'hdrgainmap' not in aux:return None
 opts={**d,'palette':None,'rollLook':None,'masks':[],'hdr':True,'synthetic':False,'strength':100,'fill':0,'compress':0}
 return hdr.finish(a.copy(),opts,aux,patch=coords)[1]
def meter(a):
 x=a[::max(1,len(a)//320),::max(1,a.shape[1]//450)]
 # High bytes of little-endian RGB16 give precisely the old (channel >> 8)
 # bins. OpenCV's native 8-bit path can count those lanes directly.
 x=np.ascontiguousarray(x,dtype='<u2').view(np.uint8)
 return [cv2.calcHist([x],[i],None,[256],[0,256]).astype(np.int32).ravel().tolist() for i in (1,3,5)]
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
 a=rawdev.preview(geometry(full(k),d),k);path=genkey(k,d)
 if not path.exists():
  z=ai(a,{**d,'mix':100},k)
  if cancel.is_set():raise InterruptedError('取消')
  # Save only the raw inference so mix and color adjustments stay reversible.
  t=tmp/'generated.npy';np.save(t,z,allow_pickle=False);os.replace(t,path)
 return path

import traceback,queue,tempfile,uuid
from concurrent.futures import ThreadPoolExecutor,Future
PID=str(os.getpid()); tmp=CACHE/('worker-'+PID);tmp.mkdir(exist_ok=True)
ml=Neural(tmp);thumbs=ThreadPoolExecutor(4)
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
receipts={};online=remote_edit.Session()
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
def thumbnail(k,f,notify=True):
 p=CACHE/(k+'-hd.jpg')
 try:
  if not p.exists():jpg(thumb(f),p,91)
  if notify:emit(thumb=k)
 except Exception:pass
# Mount new contact-sheet windows ahead of stale decode jobs.
thumb_pending=set()
thumb_guard=threading.Lock()
def queue_thumb(key,f):
 with thumb_guard:
  if key in thumb_pending:return
  thumb_pending.add(key)
 def work():
  try:
   if paths.get(key)==f:thumbnail(key,f)
  finally:
   with thumb_guard:thumb_pending.discard(key)
 thumbs.submit(work)

scan_ticket=[None]
def add(files,replace=False,start=None,origin='',resume=False,scan_key=None):
 if origin and replace and not resume:
  order=state.get(rolls.order_key(origin))
  if order:files=rolls.ordered_files(files,order)
 items=[]
 staged={}
 for f in files:
  if scan_key and scan_ticket[0]!=scan_key:return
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
   inherited=state.get('stock:'+str(f.parent).casefold())
   if inherited and 'rollLook' not in initial:initial={**initial,'rollLook':inherited}
   items.append(dict(id=k,name=f.name,file=str(f),locked=bool(state.get('lock-'+k)) and not returnpath,d=initial,snaps=state.get('snaps-'+k,[]),thumb=(CACHE/(k+'-hd.jpg')).exists()))
  except OSError:continue
 if scan_key and scan_ticket[0]!=scan_key:return
 if not items:emit(error='没有找到新的可读照片',scanKey=scan_key);return
 if replace:paths.clear()
 paths.update(staged)
 if not returnpath:
  state['last']=[str(f) for f in paths.values()];save(['last'])
 emit(items=items,scanKey=scan_key,replace=replace,origin=origin,resume=resume,folder=str(paths[items[0]['id']].parent),select=start or items[0]['id'])
 queue_raw((row["id"],staged[row["id"]],row["d"]) for row in items)
 for i in (items if len(items)<=144 else items[:18]):
  if i['thumb']:continue
  queue_thumb(i['id'],paths[i['id']])
# Share one decode between the current view and a pending adjacent proof.
# Do not lock during decoding: independent HEIC / RAW jobs can use other cores.
inflight={}
def memory_free():
 # Keep RAM available for other applications, export buffers and Windows.
 if os.name=='nt':
  import ctypes
  v=(ctypes.c_ulonglong*8)()
  v[0]=ctypes.sizeof(v)
  if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(v)):return v[2]//1048576
 return 4096
def preview_size(a,limit):
 h,w=a.shape[:2]
 return small(a,min(limit,round(max(h,w)*((13500000 if limit>3840 else 9500000)/(h*w))**.5)))
def display_budget():
 # Two 3K display buffers fit in 112 MiB. Keep a small step-back buffer
 # under memory pressure and allow a 1.25 GiB working set when available.
 return min(1280,max(112,(memory_free()-2600)//3))

def cache_budget():
 free=memory_free()
 return min(5120,max(512,free-3400))*1048576

def full(k,f=None):
 if f is None:f=paths[k]
 if ident(f)!=k:raise ValueError('源文件已更改，请重新导入')
 with decode_lock:
  if k in cache:
   a=cache.pop(k);cache[k]=a
   return a
  pending=inflight.get(k)
  if pending is None:inflight[k]=task=Future()
 if pending is not None:return pending.result()
 try:
  a=read_negative(f,k) if f.suffix[1:].lower() in RAW else decode(f)
  darkroom.source_sizes[k]=(a.shape[1],a.shape[0])
  with decode_lock:
   budget=cache_budget()
   while cache and (len(cache)>=36 or sum(v.nbytes for v in cache.values())+a.nbytes>budget):
    cache.pop(next(iter(cache)))
   if a.nbytes<=budget:cache[k]=a
  task.set_result(a)
  return a
 except BaseException as e:
  task.set_exception(e)
  raise
 finally:
  with decode_lock:inflight.pop(k,None)
import vault,printlook
library=vault.Library(HOME,emit)
def packed_view(bits,path,shared):
 if shared and os.name=='nt':
  name=path.stem+'-ram-'+secrets.token_hex(10)+'-'+str(bits.nbytes)+'.pix'
  try:
   mapping=mmap.mmap(-1,bits.nbytes,tagname='Local\\Luma-'+name)
   np.ndarray(bits.shape,np.uint16,buffer=mapping)[:]=bits
   preview_maps[path.name]=mapping
   return name
  except (OSError,ValueError,MemoryError):pass
 tmp=path.with_suffix('.part');bits.tofile(tmp);os.replace(tmp,path)
 return path.name

def build_preview(key,k,f,d,limit,epoch):
 if f.suffix[1:].lower() not in RAW or ident(f)!=k:return False
 big=full(k,f)
 if k not in rawdev.calibration:return False
 H,W=big.shape[:2]
 a=np.ascontiguousarray(preview_size(geometry(big,d,False),limit))
 del big
 rgb,gain=rawdev.develop(a,k,{})
 rgba=cv2.cvtColor(rgb,cv2.COLOR_RGB2RGBA)
 cv2.insertChannel(cv2.multiply(gain,16383.75,dtype=cv2.CV_16U),rgba,3)
 if ident(f)!=k:return False
 return library.put(key,k,a,rgba,dict(size=[W,H],cal=rawdev.calibration[k],exif=metadata(f),peakEV=float(gain.max())),epoch)

def queue_raw(items,limit=None):
 if returnpath or not library.enabled:return
 jobs=[]
 for k,f,d in items:
  if f.suffix[1:].lower() not in RAW:continue
  jobs.append((k,f,{}))
  if any(d.get(n) for n in ('crop','rotation','flip','ratio','cx','cy')):jobs.append((k,f,d))
 if jobs:library.enqueue(jobs,limit)

def from_library(k,f,d,limit,plain=False):
 if f.suffix[1:].lower() not in RAW:return
 if ident(f)!=k:raise ValueError('源文件已更改，请重新导入')
 data=library.read(k,d,limit,linear=not plain,view=True)
 if data:
  head,raw,bits=data
  rawdev.calibration[k]=tuple(head['cal'])
  darkroom.source_sizes[k]=tuple(head['size'])
  return data

def source_slice(f,k,n):
 if f.suffix[1:].lower() in RAW:
  item=library.read(k,{},library.limit,view=False) if ident(f)==k else None
  if item:
   head,a,_=item
   rawdev.calibration[k]=tuple(head['cal']);darkroom.source_sizes[k]=tuple(head['size'])
   return small(a,n)
 return small(full(k,f),n)

def disk_proof(q,f,serial,limit,obsolete):
 k=q['id'];d=dict(q['d']);d.pop('printFX',None)
 if d.get('model',-1)>=0:return False
 plain=overlay_safe(q,d)
 baked=bool(q.get('baked'))
 use_limit=limit if baked else max(limit,library.limit)
 entry=from_library(k,f,d,use_limit,plain)
 if not entry:return False
 if obsolete():return True
 head,raw,bits=entry;W,H=head['size']
 if not baked and use_limit>limit:
  bits=small(bits,limit)
  if raw is not None:raw=small(raw,limit)
 info=dict(w=W,h=H,exif=head['exif'],**rawdev.info(k))
 out=genid('proof'+str(serial)).with_suffix('.pix');base=None
 if plain:
  name=packed_view(bits,out,q.get('shared'))
  b=bits[:,:,:3];peak=head['peakEV']
  if q.get('fullFrame'):base=packed_view(bits,genid('plain'+str(serial)).with_suffix('.pix'),q.get('shared'))
 else:
  if palette.options(d)[0]:palette.prime(k,rawdev.preview(source_slice(f,k,640),k))
  buffer,tuned,aux=rawdev.prepare(raw,k,d,hdr.maps(f,k))
  b,gain=hdr.finish(process(buffer,tuned),tuned,aux)
  if obsolete():return True
  name=pixels(b,gain,out,q.get('shared'))
  peak=float(gain.max()) if gain is not None else 0
  base=packed_view(bits,genid('plain'+str(serial)).with_suffix('.pix'),q.get('shared'))
 info.update(hist=meter(b),peakEV=peak,whole=False,budget=display_budget())
 emit(surface=serial,id=k,w=b.shape[1],h=b.shape[0],file=name,base=base,baked=info if baked else None,diskHit=True)
 return True

def detection_source(f,k):
 src=large_source(f)
 if src is not None:
  darkroom.source_sizes[k]=(src.width,src.height)
  return stream_pixels(src,1440)
 if paths.get(k)==f:return rawdev.preview(source_slice(f,k,1440),k)
 a=decode(f);darkroom.source_sizes[k]=(a.shape[1],a.shape[0]);return small(a,1440)
darkroom.source_reader=detection_source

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
# Background proofs share the editor's develop path, without evicting its original.
# Replacing the demand list cancels stale work at each expensive boundary.
surface_workers=ThreadPoolExecutor(min(3,max(1,(os.cpu_count() or 4)//5)),thread_name_prefix='proof')
crop_workers=ThreadPoolExecutor(1,thread_name_prefix='crop')
surface_wanted=set()
def proof_worker(q,f):
 serial=q['serial'];k=q['id'];d=q['d']
 def obsolete():return serial not in surface_wanted
 if obsolete():return
 try:
  if not f or ident(f)!=k:raise ValueError('Source changed')
  limit=max(768,min(4608,int(q['limit'])))
  baked=bool(q.get('baked'));info=None
  if baked and (busy.locked() or memory_free()<(950 if overlay_safe(q,d) else 3600)):emit(surface=serial,id=k,failed='busy');return
  if disk_proof(q,f,serial,limit,obsolete):return
  if baked and memory_free()<3600:emit(surface=serial,id=k,failed='busy');return
  src=cache.get(k)
  if src is None:raw=None if baked else preview_region(f,d,limit)
  if obsolete():return
  if src is not None or raw is None:
   if src is None:
    try:
     rawdev.arrival.needed=lambda:active_preview[0] and active_preview[0]['id']==k
     if baked:rawdev.arrival.show=lambda raw:camera_pool.submit(early_raw,f,k,q,raw) if active_preview[0] and active_preview[0]['id']==k else None
     src=full(k)
    finally:rawdev.arrival.show=None
   if obsolete():return
   if baked and k in rawdev.calibration:
    H,W=src.shape[:2]
    info=dict(w=W,h=H,exif=metadata(f),**rawdev.info(k))
    if q.get('autoHDR') and info['peak']>1:
     d={**d,'hdr':True,'compress':0,'fill':0}
     info['autoHDR']=True
   raw=preview_size(geometry(src,d,False),limit)
   del src
  scene=cached_scene(k,d)
  plain=info and scene is None and overlay_safe(q,d)
  buffer,d,aux=rawdev.prepare(raw,k,d,hdr.maps(f,k))
  a=process(scene_mix(buffer,scene,d) if scene is not None else buffer,d,False)
  if obsolete():return
  b,gain=hdr.finish(a,d,aux)
  if obsolete():return
  # Released by the reader after the last chunk. Never reuse a name mid-read.
  out=genid('proof'+str(serial)).with_suffix('.pix')
  name=pixels(b,gain,out,q.get('shared',False))
  base=None
  if info:info.update(hist=meter(b),peakEV=float(gain.max()) if gain is not None else 0,whole=scene is not None,budget=display_budget())
  if q.get('fullFrame') or (info and not plain):
   base=genid('plain'+str(serial)).with_suffix('.pix')
   base=write_source(raw,d,f,k,base,shared=q.get('shared',False))
  emit(surface=serial,id=k,w=b.shape[1],h=b.shape[0],file=name,base=base,baked=info)
 except Exception as e:
  if not obsolete():emit(surface=serial,id=k,failed=log(e))

# A single speculative decoder serves intentional hovers. Resolve targets
# only from the indexed roll, without registering anything in the open album.
focus_worker=ThreadPoolExecutor(1,thread_name_prefix='focus')
focus_hint=[None]
def anticipate(q):
 try:
  if q is not focus_hint[0] or busy.locked() or not requests.empty():return
  key=q['id'];f=paths.get(key)
  if f is None:
   with rolls.lane_lock:
    catalog=rolls.lane_catalog.get(q.get('path'))
    if not catalog or catalog[0]!=q.get('generation'):return
    i=int(q['frame'])
    if not 0<=i<len(catalog[1]):return
    f=catalog[1][i]
  if key not in cache and f.suffix[1:].lower() in RAW and q is focus_hint[0] and not (library.path/(vault.spec(key,{},library.limit)+'.lvp')).is_file():full(key,f)
 except (KeyError,ValueError,OSError,RuntimeError):pass

def demand_proofs(q):
 global surface_wanted
 surface_wanted=set(q['keep'])
 for job in q['new']:
  pool=crop_workers if job.get('fullFrame') else surface_workers
  pool.submit(proof_worker,job,paths.get(job['id']))

# A camera JPEG is strictly a transient, colour-managed arrival layer.
# Never use it as the negative for inference, colour sampling, printing or saving.
def camera_arrival(f,k,q):
 import rawpy
 with rawpy.imread(str(f)) as r:
  data=r.extract_thumb();sz=r.sizes
  if data.format!=rawpy.ThumbFormat.JPEG:return
  flip=int(sz.flip);W,H=sz.width,sz.height
  if flip not in (0,3,5,6):return
  with Image.open(BytesIO(data.data)) as im:
   if max(im.size)<1200 or abs((im.width/im.height)/(W/H)-1)>.02:return
   im.draft('RGB',(1152,760))
   icc=im.info.get('icc_profile')
   rgb=small(np.asarray(profiled_rgb(im,icc)),1536)
 if flip:rgb=np.rot90(rgb,{3:2,5:1,6:3}[flip])
 if flip in (5,6):W,H=H,W
 if not requests.empty():return
 d=q['d']
 src=convert(geometry(rgb,d),SRGB.tobytes())
 # Only use cached automatic selections. A camera preview must not seed
 # a semantic mask or the source dimensions of a later sensor decode.
 layers=[]
 for m in d.get('masks',[]):
  typ=m['type']
  if typ in ('gain','sky'):continue
  if typ in ('face','person','autoSky') and (k not in darkroom.source_sizes or not (CACHE/(k+'-aligned4-'+typ+'.png')).is_file()):continue
  layers.append(m)
 d={**d,'masks':layers,'hdr':False,'palette':None}
 image=process(src,d,True)
 if layers:image,_=hdr.finish(image,d,{'_source':(f,k)})
 if not requests.empty():return
 name=pixels(image,None,genid('afterc'+str(q['ticket']%2)).with_suffix('.pix'),q.get('shared',False))
 emit(arrival=q['ticket'],camera=True,id=k,w=image.shape[1],h=image.shape[0],file=name)

camera_pool=ThreadPoolExecutor(1,thread_name_prefix='arrival')
active_preview=[None]
def early_raw(f,k,q,raw):
 q=active_preview[0]
 if not q or q['id']!=k or q.get('detail') or q.get('zoomAI') or q.get('fast'):return
 d=q['d']
 # Automatic selections can wait on full(k). Never request them recursively.
 if d.get('masks') or palette.options(d)[0] or cached_scene(k,d) is not None:return
 src=preview_size(geometry(raw,d,False),min(4608,max(1600,int(q.get('limit',3072)))))
 if q.get('autoHDR') and rawdev.info(k)['peak']>1:d={**d,'hdr':True,'compress':0,'fill':0}
 a,tuned,aux=rawdev.prepare(src,k,d,hdr.maps(f,k))
 b,gain=hdr.finish(process(a,tuned),tuned,aux)
 if q is not active_preview[0]:return
 ticket=q['ticket']
 name=pixels(b,gain,genid('afterp'+str(ticket%2)).with_suffix('.pix'),q.get('shared',False))
 emit(arrival=ticket,rawDraft=True,interactive=bool(overlay_safe(q,d)),frameW=raw.shape[1]*2,frameH=raw.shape[0]*2,autoHDR=d is not q['d'],peak=rawdev.info(k)['peak'],id=k,w=b.shape[1],h=b.shape[0],file=name)
def overlay_safe(q,d):
 return q.get('overlay',-1)==-1 and not set(d).difference(('rating','hdr','compress','fill','strength')) and d.get('hdr') and not d.get('compress') and not d.get('fill') and d.get('strength',100)==100
def previewloop():
 prev=None;big=None;stream=None;original=None;bases={};proxy=None;disk=None;disk_key=None
 stages={}
 while True:
  q=requests.get()
  while not requests.empty():q=requests.get()
  try:
   k=q['id'];d=q['d'];ticket=q['ticket'];t=time.perf_counter()
   size=min(4608,max(1600,int(q.get('limit',2880))))
   wanted=vault.spec(k,d,size) if not q.get('detail') and not q.get('zoomAI') and d.get('model',-1)<0 else None
   if k==prev and disk and wanted!=disk_key:prev=None
   if k!=prev or q.get("needInfo"):
    f=paths[k]
    if ident(f)!=k:raise ValueError('源文件已更改，请重新导入')
    if k!=prev:
     big=stream=prev=proxy=None;stages.clear();bases.clear();raw=a=b=gain=stage=aux=None
     disk=from_library(k,f,d,size,overlay_safe(q,d)) if wanted else None
     disk_key=wanted if disk else None
     stream=None if disk else large_source(f)
     if not disk and stream is None:
      if k not in cache and q.get('arrival') and f.suffix[1:].lower() in RAW:
       camera_pool.submit(camera_arrival,f,k,q)
       rawdev.arrival.show=lambda raw:camera_pool.submit(early_raw,f,k,q,raw)
      try:big=full(k)
      finally:rawdev.arrival.show=None
     prev=k
    if disk:
     width,height=disk[0]['size']
     original=np.ascontiguousarray(small(disk[2],640)[:,:,:3])
    elif stream is not None:
     width,height=stream.width,stream.height
     original=stream_pixels(stream,640)
    else:
     height,width=big.shape[:2];original=small(big,640)
    darkroom.source_sizes[k]=(width,height)
    if not disk:original=rawdev.preview(original,k)
    if disk and any(d.get(n) for n in ('crop','rotation','ratio','flip')):original=rawdev.preview(source_slice(f,k,640),k)
    palette.prime(k,original)
    source=rawdev.info(k) if k in rawdev.calibration else hdr.info(f,k)
    if q.get('autoHDR') and source.get('peak',1)>1 and k in rawdev.calibration:d={**d,'hdr':True,'compress':0,'fill':0}
    emit(info=k,autoHDR=d is not q['d'],w=width,h=height,exif=disk[0]["exif"] if disk else metadata(f),stats=stats(original),**source)
   scene=cached_scene(k,d)
   # A newly focused frame can be developed while the full sensor-resolution
   # crop and comparison original are still pending. Never send this as final.
   if k not in rawdev.calibration and q.get('arrival') and not q.get('detail') and not q.get('zoomAI') and not q.get('fast') and max(width,height)>2000 and requests.empty():
    try:
     source=small(geometry(big,d,False),1360) if stream is None else stream_pixels(stream_geometry(stream,d),1360)
     src,tuned,aux=rawdev.prepare(source,k,d,hdr.maps(f,k))
     if scene is not None:src=scene_mix(src,scene,d)
     if not requests.empty():continue
     first,boost=hdr.finish(process(src,tuned,True),tuned,aux)
     if not requests.empty():continue
     name=pixels(first,boost,genid('afterp'+str(ticket%2)).with_suffix('.pix'),q.get('shared',False))
     emit(arrival=ticket,id=k,w=first.shape[1],h=first.shape[0],file=name)
    except Exception:pass
    finally:source=src=first=boost=None
   if q.get('detail'):
    if not requests.empty():continue
    if stream is not None:
     geo=stream_geometry(stream,d);W,H=geo.width,geo.height
    else:
     geo=geometry(big,d,False);H,W=geo.shape[:2]
    n=min(max(int(q['n']),128),3072)
    x=min(max(0,int(q['x'])),max(W-n,0));y=min(max(0,int(q['y'])),max(H-n,0))
    coords=(W,H,x,y,n)
    if stream is not None:raw_tile=stream_pixels(geo.crop(x,y,min(n,W-x),min(n,H-y)))
    else:raw_tile=geo[y:y+n,x:x+n].copy()
    del geo
    tile,d,aux=rawdev.prepare(raw_tile,k,d,hdr.maps(paths[k],k))
    b=process(scene_mix(tile,scene,d,coords) if scene is not None else tile,d,patch=coords)
    b,gain=hdr.finish(b,d,aux,q.get('overlay',-1),coords)
    if not requests.empty():continue
    bn=genid('tile-b'+str(q['detail']%3));an=genid('tile-a'+str(q['detail']%3))
    bn=bn.with_suffix('.pix');an=an.with_suffix('.pix')
    write_source(raw_tile,d,paths[k],k,bn,coords);pixels(b,gain,an)
    emit(detail=q['detail'],ticket=ticket,id=k,w=b.shape[1],h=b.shape[0],before=bn.name,after=an.name,bounds=[x/W,y/H,b.shape[1]/W,b.shape[0]/H])
    continue
   if not requests.empty():continue
   fast=q.get('fast',False);patch=q.get('zoomAI',False);key=aikey(k,d)
   limit=min(4608,max(1600,int(q.get('limit',2880))))
   base=(k,key[5:11],limit,patch,key[:5] if patch else None)
   plain=not patch and scene is None and k in rawdev.calibration and overlay_safe(q,d)
   if disk and not plain and disk[1] is None:
    disk=from_library(k,paths[k],d,size)
    if not disk:
     prev=None
     if requests.empty():requests.put(q)
     continue
   if disk and plain:
    head,_,bits=disk
    path=genid('before4').with_suffix('.pix')
    name=packed_view(bits,path,q.get('shared'))
    emit(render=ticket,diskHit=True,budget=display_budget(),id=k,same=True,gpuTone=False,whole=False,hist=meter(bits[:,:,:3]),peakEV=head['peakEV'],fast=fast,version=ticket,before=name,after=name,ai=False,w=bits.shape[1],h=bits.shape[0],ms=round(1000*(time.perf_counter()-t)))
    continue
   if base in bases:
    raw,before,baseline_version,coords,base_name,identity=bases[base]
   else:
    coords=None
    if disk:raw=disk[1]
    elif stream is not None:
     geo=stream_geometry(stream,d);gw,gh=geo.width,geo.height
     if patch:
      n=128 if d.get('model')==5 else int(d.get('patch',384))
      x=max(0,min(gw-n,int(d.get('px',.5)*gw)-n//2));y=max(0,min(gh-n,int(d.get('py',.5)*gh)-n//2))
      coords=(gw,gh,x,y,n)
      raw=stream_pixels(geo.crop(x,y,min(n,gw-x),min(n,gh-y)))
     else:
      cap=round(max(gh,gw)*((13500000 if limit>3840 else 9500000)/(gh*gw))**.5)
      raw=stream_pixels(geo,min(limit,cap))
     del geo
     if not requests.empty():continue
    elif patch:
     geo=geometry(big,d,False);coords=rect(geo,d);raw=region(geo,d);del geo
    else:
     # Crop at sensor resolution. Bound working memory on square and panoramic files.
     geo=geometry(big,d,False);gh,gw=geo.shape[:2]
     cap=round(max(gh,gw)*((13500000 if limit>3840 else 9500000)/(gh*gw))**.5)
     raw=small(geo,min(limit,cap));del geo
     if not requests.empty():continue
    while bases and (len(bases)>=4 or sum(b[0].nbytes for b in bases.values())>115000000):
     evict=next((k0 for k0 in bases if k0[2]<=1100),next(iter(bases)))
     bases.pop(evict)
    index=next(i for i in range(5) if genid('before'+str(i)).with_suffix('.pix') not in [b[1] for b in bases.values()])
    before=genid('before'+str(index))
    before=before.with_suffix('.pix');baseline_version=ticket
    identity=None
    if disk:base_name=packed_view(disk[2],before,q.get("shared"))
    elif plain:
     rgb0,g0=rawdev.develop(raw,k,{})
     base_name=pixels(rgb0,g0,before,q.get('shared',False))
     identity=(meter(rgb0),float(g0.max()));del rgb0,g0
    else:base_name=write_source(raw,d,paths[k],k,before,coords,q.get('shared',False))
    bases[base]=raw,before,ticket,coords,base_name,identity
   if wanted and not disk and not fast and k in rawdev.calibration and not (library.path/(wanted+'.lvp')).is_file():queue_raw([(k,paths[k],d)],limit)
   if plain and identity:
    if requests.empty():emit(render=ticket,id=k,same=True,gpuTone=False,whole=False,hist=identity[0],peakEV=identity[1],fast=fast,version=baseline_version,before=base_name,after=base_name,ai=False,w=raw.shape[1],h=raw.shape[0],ms=round(1000*(time.perf_counter()-t)))
    continue
   stage=None
   cacheable=not patch and scene is None and (d.get('masks') or d.get('hdr') or k in rawdev.calibration)
   has=patch and key in samples
   if cacheable:
    # Each source version identifies a unique native crop and working size.
    # Cache the unmasked image and RAW gain before any local or HDR operation.
    upstream={field:value for field,value in d.items() if field not in ('masks','hdr','strength','headroom','fill','compress','synthetic')}
    needs_gain=bool(d.get('hdr') or any(m.get('type')=='gain' for m in d.get('masks',[])))
    stamp=(k,baseline_version,needs_gain,json.dumps(upstream,sort_keys=True,separators=(',',':')))
    # One native-resolution pipeline across press, motion and release.
    stage=stages.setdefault(False,{})
    if stamp!=stage.get('stamp'):
     sensor=(baseline_version,needs_gain,tuple(d.get(s) for s in ('ev','warm','tint','high','rawRecovery')))
     if k in rawdev.calibration and stage.get('sensor')==sensor:
      a=stage['rgb'];aux=stage['aux'];tuned=rawdev.remaining(d)
     else:
      a,tuned,aux=rawdev.prepare(raw,k,d,hdr.maps(paths[k],k))
      stage.clear()
      stage.update(sensor=sensor,rgb=a,aux=aux)
     if not fast and not requests.empty():continue
     stage.pop('layers',None);stage.pop('local_snapshot',None);stage.pop('palette_frame',None)
     stage.update(base=process(a,tuned,False,stage=stage),stamp=stamp)
    b=stage['base'].copy();aux=stage['aux']
   else:
    raw,d,aux=rawdev.prepare(raw,k,d,hdr.maps(paths[k],k))
    if has:
     b=samples[key]
     if d.get('model') in (3,4) and not d.get('up'):b=cv2.resize(b,(raw.shape[1],raw.shape[0]),interpolation=cv2.INTER_AREA)
     a=blend(raw,b,d)
    elif not patch and scene is not None:a=scene_mix(raw,scene,d)
    else:a=raw
    b=process(a,d,False,coords if patch and d.get("model",-1)<3 else None)
   if not fast and not requests.empty():continue
   histogram=[]
   same=bool(plain)
   direct=bool(fast and q.get('gpuTone') and aux.get('rawGain') is not None and d.get('hdr') and not patch and q.get('overlay',-1)==-1 and not any(m.get('boost') for m in d.get('masks',[])))
   if direct:d={**d,'strength':100,'fill':0,'compress':0}
   b,gain=hdr.finish(b,d,aux,q.get("overlay",-1),coords if patch else None,preview=lambda c:histogram.extend(meter(c)),stage=stage)
   if not fast and not requests.empty():continue
   after=genid('after'+('f'+str(ticket%4) if fast else 'h'+str(ticket%2))).with_suffix('.pix')
   result=base_name if same else pixels(b,gain,after,q.get('shared',False))
   emit(render=ticket,diskHit=bool(disk),id=k,same=same,gpuTone=direct,whole=scene is not None,hist=histogram or meter(b),peakEV=float(gain.max()) if gain is not None else 0,fast=fast,version=baseline_version,before=base_name,after=result,ai=has,w=b.shape[1],h=b.shape[0],ms=round(1000*(time.perf_counter()-t)))
  except Exception as e:
   prev=None
   emit(error=log(e),bad=q.get('ticket'),tileError=bool(q.get('detail')))
  finally:
   stream=geo=None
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
   thumbpath=CACHE/(k+'-hd.jpg')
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
 d=dict(d);fx=d.pop('printFX',None)
 emit(stage='解码与构图',phase=1)
 base=full(k)
 if palette.options(d)[0]:palette.prime(k,rawdev.preview(small(base,640),k))
 a,d,aux=rawdev.prepare(geometry(base,d,False),k,d,hdr.maps(f,k))
 del base
 if q.get('send'):pass
 else:
  scene=cached_scene(k,d)
  if scene is not None and d.get('mix',45)>0:
   a=blend(a,scene,d) if d.get('up') else scene_mix(a,scene,d)
  else:a=ai(a,d,k)
 if cancel.is_set():raise InterruptedError('已取消')
 emit(stage='全分辨率调色',phase=2)
 a=process(a,d)
 limit=int(q.get('limit',0))
 if 0<limit<max(a.shape[:2]):
  scale=limit/max(a.shape[:2])
  a=photoprint.continuous_tone(a,max(1,round(a.shape[1]*scale)),max(1,round(a.shape[0]*scale)))
 if fmt in ['hdr','linear','pq'] and not d.get('hdr'):raise ValueError('请先启用 HDR')
 a,gain=hdr.finish(a,d,aux)
 if fmt!='print' and not q.get('send'):a=printlook.finish(a,fx)
 suffix={'print':'jpg','spng':'png','spng16':'png','stif':'tif','p3jpg':'jpg','hdr':'jpg','linear':'tif','pq':'heic'}.get(fmt,fmt)
 path=unique(dest,stem+('-Print' if fmt=='print' else '-HDR' if fmt in ('linear','hdr','pq') else '-Luma'),'.'+suffix)
 tmpfile=dest/('.luma-'+uuid.uuid4().hex+'.'+suffix)
 try:
  emit(stage='色彩转换与编码',phase=3)
  date=naming.capture(f) if q.get('capture') else None
  tags=b''
  if q.get('exif') and not back:
   try:tags=camera_data(f,fmt in ('p3jpg','hdr','pq','tif','linear','png'),bool(q.get('gps')))
   except Exception:pass
   if not tags:emit(note=f.name+' 没有可移植的拍摄参数')
  if date:
   dt=date.strftime('%Y:%m:%d %H:%M:%S')
   if not tags:
    ex=Image.Exif();ex[306]=dt;ex[34665]={36867:dt,36868:dt};tags=ex.tobytes()
  if fmt=='print':
   layout=prepare_layout(f,q['layout'])
   layout['printFX']=fx
   if layout.get('autoOrientation'):layout['landscape']=a.shape[1]>a.shape[0]
   photoprint.save_page(convert(a,P3,SRGB.tobytes()),tmpfile,layout,SRGB.tobytes(),tags)
  elif fmt in ("hdr","linear","pq"):hdr.save_hdr(a,gain,tmpfile,fmt,int(q.get("quality",96)),tags,date)
  else:write(a,tmpfile,fmt,int(q.get('quality',95)),tags,date)
  if tags and fmt in ('spng16','png'):capturemeta.png(tmpfile,tags)
  if tags and fmt in ('stif','tif','linear'):capturemeta.tiff(tmpfile,tags)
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
def receipt_image(path):
 # Make a small display-only reference to the actual print. It contains no
 # EXIF, and is never read back into the editor or used for the next export.
 try:
  import base64
  with Image.open(path) as im:
   im.draft('RGB',(480,480));im.thumbnail((860,860))
   dst=BytesIO()
   im.convert('RGB').save(dst,'JPEG',quality=90)
   return base64.b64encode(dst.getvalue()).decode('ascii')
 except Exception:return None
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
   k=item['id'];d=dict(item['d']);fx=d.pop('printFX',None)
   base=full(k)
   if palette.options(d)[0]:palette.prime(k,rawdev.preview(small(base,640),k))
   raw,d,aux=rawdev.prepare(small(geometry(base,d,False),size),k,d,hdr.maps(paths[k],k))
   del base
   scene=cached_scene(k,d)
   if scene is not None and d.get('mix',45)>0:raw=scene_mix(raw,scene,d)
   b=process(raw,d)
   a,_=hdr.finish(b,d,aux);a=printlook.finish(a,fx)
   emit(progress=part.index(item)+1,total=len(part),seconds=round(time.monotonic()-t,1),contact=True)
   return Image.fromarray(cv2.convertScaleAbs(convert(a,P3,SRGB.tobytes()),alpha=1/257))
  temp=dest/('.luma-'+uuid.uuid4().hex+'.jpg')
  try:
   photoprint.contact_page(part,cfg,frame,temp,SRGB.tobytes(),page)
   if cancel.is_set():break
   out=unique(dest,'Luma-Contact-%02d'%page,'.jpg')
   temp.rename(out)
   receipts[str(out)]=out
   emit(saved=part[0]['id'],path=str(out),printable=True,face=receipt_image(out))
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
   a=rawdev.preview(region(geometry(full(k),d),d),k);t=time.monotonic()
   ai(a,d,k,True);emit(ready=k,elapsed=round(time.monotonic()-t,2))
  elif op=='match':
   f=Path(q['paths'][0]);emit(matched=k,reference=f.name,stats=[stats(rawdev.preview(small(full(k),640),k)),stats(decode(f))])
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
     emit(saved=k,path=str(out),back=q.get('back',False),printable=q.get('format')=='print',face=receipt_image(out) if q.get('format')=='print' else None)
    except InterruptedError:break
    except Exception as e:emit(failed=k,reason=log(e))
 except Exception as e:emit(error=log(e))
 finally:busy.release();emit(done=True,cancelled=cancel.is_set())
strip_latest=[None]
strip_pool=ThreadPoolExecutor(2)
def strip_look(k,look,batch,cover=None):
 try:
  if not cover and batch!=strip_latest[0]:return
  key=hashlib.blake2s(json.dumps(look,sort_keys=True).encode(),digest_size=8).hexdigest()
  dst=CACHE/('grade-'+k+'-'+key+'.jpg')
  if not dst.exists():
   with Image.open(CACHE/(k+'-hd.jpg')) as im:
    im.thumbnail((460,460))
    a=convert(np.asarray(im.convert('RGB')).astype('uint16')*257,SRGB.tobytes())
   if not cover and batch!=strip_latest[0]:return
   b=process(a,{'rollLook':look},True)
   if look.get('params',{}).get('palette'):palette.quick(b,{'rollLook':look},k)
   if look.get('singlePalette'):palette.quick(b,{'palette':look['singlePalette']},k)
   if not cover and batch!=strip_latest[0]:return
   jpg(convert(b,P3,SRGB.tobytes()),dst,90)
  if cover:emit(coverGraded=cover,token=batch,key=k,url=dst.name)
  elif batch==strip_latest[0]:emit(stripBatch=batch,stripFrame=k,url=dst.name)
 except Exception:pass
look_latest=[None];color_latest=[None]
look_reader=ThreadPoolExecutor(1)
look_workers=ThreadPoolExecutor(3)
color_worker=ThreadPoolExecutor(1)
def color_pass(q):
 try:
  if color_latest[0]!=q['ticket']:return
  # The GPU samples the same RGB cube as grade.dll, with blue along the X axis.
  lut=make(q['d'],25)
  if color_latest[0]!=q['ticket']:return
  dest=genid('lut'+str(q['ticket']%4)).with_suffix('.pix')
  rgba=np.ones((25,25,25,4),np.float16);rgba[:,:,:,:3]=lut
  tmp_lut=dest.with_suffix('.lutpart');rgba.tofile(tmp_lut);os.replace(tmp_lut,dest)
  emit(colorPass=q['ticket'],id=q['id'],lut=dest.name)
 except Exception:pass
def one_look(k,source,recipe,index,request,dest,scene=None):
 try:
  if look_latest[0]!=request:return
  if not dest.exists():
   source,recipe,aux=rawdev.prepare(source,k,recipe,hdr.maps(paths[k],k))
   if scene is not None:source=scene_mix(source,scene,recipe)
   b=process(source,recipe,True)
   if (recipe.get('hdr') or recipe.get('masks') or palette.options(recipe)[0]) and k in paths:b=hdr.finish(b,recipe,aux)[0]
   if look_latest[0]!=request:return
   jpg(convert(b,P3,SRGB.tobytes()),dest,92)
  if look_latest[0]==request:emit(lookReady=k,request=request,index=index,url=dest.name)
 except Exception as e:log(e)
def looks(q):
 try:
  k=q['id'];request=q['request'];todo=[]
  if look_latest[0]!=request:return
  options=q.get('source',{})
  for i,p in enumerate(q['presets']):
   p={**options,**p}
   key=hashlib.blake2s(json.dumps(['v4' if paths[k].suffix[1:].lower() in RAW else 'v3',p],sort_keys=True).encode(),digest_size=8).hexdigest()
   dest=CACHE/('look-'+k+'-'+key+'.jpg')
   if dest.exists():emit(lookReady=k,request=request,index=i,url=dest.name)
   else:todo.append((p,i,dest))
  if not todo or look_latest[0]!=request:return
  src=preview_region(paths[k],options,430)
  if src is None:src=small(geometry(source_slice(paths[k],k,library.limit),options,False),430)
  scene=cached_scene(k,options)
  first=int(q.get('first',0))
  todo.sort(key=lambda t:(not first<=t[1]<first+8,abs(t[1]-first)))
  for p,i,dest in todo:
   if look_latest[0]!=request:break
   look_workers.submit(one_look,k,src,p,i,request,dest,scene)
 except Exception as e:log(e)
matte_pool=ThreadPoolExecutor(1,thread_name_prefix='matte')
matte_focus=[None]
def warm_mattes(k,f):
 try:
  for kind in ('face','person','autoSky'):
   if matte_focus[0]!=k or not requests.empty() or paths.get(k)!=f or busy.locked():return
   darkroom.semantic(f,k,kind)
 except Exception:pass  # Optional. A requested detection reports errors in the panel.

def find_subject(k,f,mode,num,d):
 try:
  import darkroom
  if mode not in ('face','autoSky','person'):raise ValueError('unknown subject')
  z=darkroom.semantic(f,k,mode)
  geom=tuple(d.get(field,0) for field in ('rotation','flip','ratio','crop','cx','cy'))
  visible=hdr.project_mask(z,darkroom.source_sizes[k],geom,640,640,None)
  emit(matteReady=num,id=k,found=bool(np.count_nonzero(visible>.25)>8),kind=mode)
 except Exception as e:
  log(e);emit(matteReady=num,id=k,matteError=True,kind=mode)
palette_serial=[0]
def style_palette(k,f,serial,d):
 try:
  if serial!=palette_serial[0]:return
  # The preview thread normally primes the original first.
  with palette.styles_lock:primed=k in palette.sources
  if not primed:
   original=preview_region(f,{},640)
   if original is None:original=source_slice(f,k,640)
   palette.prime(k,rawdev.preview(original,k))
  if serial!=palette_serial[0]:return
  result=palette.proofs(f,k,d)
  if serial==palette_serial[0]:
   emit(paletteProof=k,serial=serial,**result)
 except Exception as e:
  log(e);emit(paletteProof=k,serial=serial,failedProof=True)
# Only geometry-dependent masks and two film transforms cross the IPC boundary.
# No source pixels and no per-drag network / disk work on a resident preview.
material_worker=ThreadPoolExecutor(1,thread_name_prefix='material')
material_current=[None]
def build_material(q):
 serial=q['serial']
 try:
  k=q['id'];f=paths[k];d=q['d'];w,h=q['w'],q['h']
  if q is not material_current[0]:return
  if k not in rawdev.calibration or ident(f)!=k:raise ValueError("Negative unavailable")
  if min(w,h)<1 or w*h>13500000:raise ValueError("Preview dimensions")
  params=rawdev.remaining(d)
  if palette.options(d)[0]:emit(material=serial,failed="palette");return
  # The first 2*49^3 texels hold two RGBA16F cubes. Two masks share RG16F.
  n=49**3
  rows=(n*8+w*h*2+4095)//4096
  data=np.zeros((rows,4096),np.float16)
  cubes=data.ravel()[:n*8].reshape(2,n,4)
  for i in range(2):
   lut=make({**params,'amount':i*100} if q['mix'] else params,49)
   cubes[i,:,:3]=lut.reshape(n,3)
  planes=data.ravel()[n*8:n*8+w*h*2].reshape(h,w,2)
  aux=hdr.maps(f,k)
  luma=np.broadcast_to(np.float32(0),(h,w))
  for i,m in enumerate(q.get('planes',[])):
   if q is not material_current[0]:return
   if m:planes[:,:,i]=hdr.mask(m,luma,aux,d,None)
  if q is not material_current[0]:return
  out=genid('proof'+str(serial)).with_suffix('.pix')
  data.tofile(out)
  emit(material=serial,id=k,file=out.name,rows=rows)
 except Exception as e:emit(material=serial,failed=log(e))

finish_current=[None]
finish_worker=ThreadPoolExecutor(1)
def finish_proof(q):
 if finish_current[0] is not q:return
 try:
  result=printlook.proof(q['image'],q['fx'])
  if finish_current[0] is q:emit(finishSerial=q['serial'],image=result,id=q['id'])
 except Exception:
  if finish_current[0] is q:emit(finishSerial=q['serial'],failed=True,id=q['id'])
 finally:
  if finish_current[0] is q:finish_current[0]=None

def handle(q):
 global destination
 op=q['op']
 if op=='paletteProof':
  palette_serial[0]=q['serial']
  look_reader.submit(style_palette,q['id'],paths[q['id']],q['serial'],q.get('d',{}));return
 if op=='warmMasks':
  k=matte_focus[0]=q.get('id')
  if k in paths:matte_pool.submit(warm_mattes,k,paths[k])
  return
 if op=='findSubject':
  fast_ui.submit(find_subject,q['id'],paths[q['id']],q['kind'],q['num'],q.get('d',{}));return
 if op=='quit':
  if busy.locked():
   cancel.set();online.interrupt()
   def finish_close():
    with busy:incoming.put(dict(op='quit'))
   threading.Thread(target=finish_close,daemon=True).start()
   emit(note='等待当前分块安全结束')
   return
  library.close()
  for primitive in CACHE.glob(PID+'-*.pix'):
   try:primitive.unlink()
   except OSError:pass
  emit(quit=True)
 elif op=='pickCube':fast_ui.submit(stocks.install,q['paths'],emit)
 elif op=='connections':remote_edit.configuration(q,emit)
 elif op=='cloudRun':
  if returnpath or not busy.acquire(blocking=False):emit(cloudError='请等待当前操作完成');return
  cancel.clear()
  threading.Thread(target=online.generate,args=(q,dict(paths),full,cached_scene,scene_mix,cancel,busy,emit),daemon=True).start()
 elif op=='cloudDrop':online.current=None
 elif op=='continueCloud':
  path=receipts.get(q.get('file'))
  if busy.locked() or not path or not path.is_file():raise ValueError('无法打开新照片')
  add([path],True)
 elif op=='cloudSave':
  try:
   path=online.save(q,destination,unique,emit)
   receipts[str(path)]=path
   emit(cloudSaved=str(path))
  except Exception:emit(cloudSaveError='保存失败，请检查输出文件夹')
 elif op=='photoLock':
  k=q['id'];flag='lock-'+k
  if k not in paths or returnpath:emit(photoLock=k,lockError=True);return
  old=state.get(flag,False);prev=state.get(k)
  try:
   state[flag]=bool(q['locked'])
   # Materialize even an empty inherited look, so later roll changes cannot leak in.
   state[k]={**(prev or {}),'rollLook':q.get('look')}
   save([flag,k])
   emit(photoLock=k,locked=state[flag])
  except Exception:
   state[flag]=old
   if prev is None:state.pop(k,None)
   else:state[k]=prev
   emit(photoLock=k,lockError=True)
 elif op=='saveSet':
  changes=q['edits']
  for key,edit in changes.items():
   if state.get('lock-'+key):changes[key]={**state.get(key,{}),'rating':edit.get('rating',0)}
  state.update(changes);save(changes);emit(savedSet=True)
  queue_raw((k,paths[k],v) for k,v in changes.items() if k in paths and any(v.get(n) for n in ('crop','rotation','ratio','flip')))
 elif op=='snap':
  key='snaps-'+q['id']
  state[key]=q['snaps'][-12:];save([key]);emit(note='已保存本地快照')
 elif op=='display':emit(screens=displayinfo.outputs())
 elif op=='diagnostic':
  (HOME/'validation'/'graphics.json').write_text(json.dumps(q.get('info',{}),ensure_ascii=False),'utf8')
 elif op=='finishProof':finish_current[0]=q;finish_worker.submit(finish_proof,q)
 elif op=='vaultStatus':library.status(True)
 elif op in ('vaultPrefs','vaultFolder'):
  def configure_cache():
   library.configure(q)
   if not q.get('clear') and library.enabled and (q.get('enabled') or q.get('paths') or q.get('resetPath')):
    queue_raw((k,f,state.get(k,{})) for k,f in list(paths.items()))
  fast_ui.submit(configure_cache)
 elif op=='vaultBuild':
  library.limit=max(1600,min(4608,int(q.get('limit',3072))))
  queue_raw((k,f,state.get(k,{})) for k,f in list(paths.items()))
 elif op=='init':
  library.limit=max(1600,min(4608,int(q.get('limit',3072))))
  library.status(True)
  emit(screens=displayinfo.outputs())
  emit(init=True,customStocks=stocks.catalog(),recent=bool(state.get('last')),dest=str(destination),back=bool(returnpath),films=[p.stem for p in FILM])
  if returnpath:add([returnpath],True)
  elif len(sys.argv)>1 and Path(sys.argv[1]).is_file():add([sys.argv[1]],True)
 elif op=='lastSession':
  ff=[Path(p) for p in state.get('last',[]) if Path(p).is_file()]
  if ff:add(ff,True,origin=str(ff[0].parent))
  else:emit(scanFailed='找不到上次选片的文件')
 elif op=='rollEnd':lane_pool.submit(rolls.roll_end,q,emit,thumbnail)
 elif op=='joinWindow':
  rolls.join_token=q['token']
  if q.get('path'):lane_pool.submit(rolls.join_window,q,emit,thumbnail)
 elif op=='laneWindow':fast_ui.submit(rolls.lane_window,q,emit,thumbnail,lane_pool)
 elif op in ('files','returned'):
  if q.get('loose'):add(q['paths'],True,origin=str(Path(q['paths'][0]).parent))
  elif len(q['paths'])==1 and ident(q['paths'][0]) in paths:emit(select=ident(q['paths'][0]))
  else:add(q['paths'],start=ident(q['paths'][0]))
 elif op=='folder':
  if busy.locked():emit(note='待当前任务结束再切换文件夹');return
  p=Path(q['paths'][0]);files=list(sources.photos(p,False,EXT))
  if files:add(files,True,origin=str(p))
  else:emit(emptyFolder=str(p))
 elif op=='inkPreview':fast_ui.submit(caption_preview,q,paths[q['id']])
 elif op=='saveRollLook':
  keys=[key for key in q['ids'] if not state.get('lock-'+key)]
  if not keys or returnpath or any(k not in paths for k in keys):raise ValueError('请重新打开胶卷')
  p=paths[keys[0]].parent
  if any(paths[k].parent!=p for k in keys):raise ValueError('请选择同一胶卷的照片')
  stock='stock:'+str(p).casefold()
  changed={stock:q.get('look')} if q.get('managed') else {}
  for k in keys:
   item={**state.get(k,{})}
   next_look=(q.get('restore') or {}).get(k,q.get('look'))
   if next_look:item['rollLook']=next_look
   else:item.pop('rollLook',None)
   changed[k]=item
  old={k:state.get(k) for k in changed}
  state.update(changed)
  try:save(changed)
  except Exception:
   for k,v in old.items():
    if v is None:state.pop(k,None)
    else:state[k]=v
   raise
  emit(rollLookSaved=q['token'])
 elif op in ('pickRollFiles','pickRollFolder'):
  fast_ui.submit(rolls.choose_sources,q,emit,lambda k,f:thumbs.submit(thumbnail,k,f),roll_picks)
 elif op=='rolls':
  rolls.merge_pairs=bool(q.get('pairs',False))
  fast_ui.submit(rolls.library,emit,state=state)
 elif op=='thumbWindow':
  for k in q.get('ids',[])[:160]:
   if k in paths:queue_thumb(k,paths[k])
 elif op=='rollThumbs':
  for k in q['ids']:
   if k in paths:thumbs.submit(thumbnail,k,paths[k])
 elif op=='rollTransfer':
  if returnpath or busy.locked():emit(rollDone=True,issues=['请等待当前任务完成'],links=[]);return
  keys=list(dict.fromkeys(q.get('ids',[])))
  selection=roll_picks if q.get('picked') else paths
  if any(k not in selection for k in keys) or (not keys and not q.get('create')):
   emit(rollDone=True,issues=['请重新选择照片'],links=[]);return
  entries=[(k,selection[k]) for k in keys]
  busy.acquire();cancel.clear()
  def report(**data):
   if data.get('rollDone') and data.get('links'):queue_raw((b,Path(path),state.get(b,{})) for a,b,path in data['links'])
   if data.get('rollDone') and data['removed'] and not q.get('picked'):
    for a,b,path in data['links']:
     paths.pop(a,None);paths[b]=Path(path)
    state['last']=[str(f) for f in paths.values()]
    try:save(['last'])
    except Exception as e:data['issues'].append(str(e))
   emit(**data)
  threading.Thread(target=rolls.transfer,args=(q,entries,report,cancel,busy,state,save),daemon=True).start()
 elif op=='sources':fast_ui.submit(sources.roots,emit)
 elif op=='browse':fast_ui.submit(sources.list_folder,q,EXT,emit)
 elif op=='loadDirectory':
  if busy.locked():emit(scanFailed='请先等待当前任务完成');return
  fast_ui.submit(sources.scan,q,EXT,incoming,emit,lambda:scan_ticket[0]==q.get('scanKey'))
 elif op=='scanned':
  if q.get('scanKey')!=scan_ticket[0]:return
  if busy.locked():emit(note='处理任务进行中，请稍后导入');return
  add(q['files'],True,origin=q['origin'],scan_key=q.get('scanKey'))
 elif op=='looks':
  look_latest[0]=q['request']
  look_reader.submit(looks,q)
 elif op=='coverGrade':
  key=q.get('id','')
  look=state.get('stock:'+q['path'].casefold())
  if look and len(key)==20 and all(c in '0123456789abcdef' for c in key):
   strip_pool.submit(strip_look,key,look,q['token'],q['path'])
 elif op=='stripLooks':
  strip_latest[0]=q['batch']
  for k,look in q['recipes'].items():
   if k in paths:strip_pool.submit(strip_look,k,look,q['batch'])
 elif op=='colorPass':
  color_latest[0]=q['ticket']
  color_worker.submit(color_pass,q)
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
 elif op=='anticipate':
  focus_hint[0]=q
  if q.get('id'):focus_worker.submit(anticipate,q)
 elif op=='surfaces':demand_proofs(q)
 elif op=='releaseProof':
  for prefix in ('proof','plain'):
   try:
    path=genid(prefix+str(int(q['serial']))).with_suffix('.pix')
    preview_maps.pop(path.name,None);path.unlink(missing_ok=True)
   except OSError:pass
 elif op=='material':material_current[0]=q;material_worker.submit(build_material,q)
 elif op=='verifyPreview':
  k=q['id']
  try:valid=k in paths and ident(paths[k])==k
  except OSError:valid=False
  emit(verified=q['ticket'],id=k,valid=valid,budget=display_budget())
 elif op=='preview':active_preview[0]=q;requests.put(q)
 elif op=='cancel':cancel.set();online.interrupt()
 elif op in ('patch','scene','export','reference','rr'):
  if not busy.acquire(blocking=False):emit(note='上一项任务仍在运行');return
  cancel.clear();emit(stage='准备处理',started=True)
  if op=='reference':q['op']='match'
  threading.Thread(target=run,args=(q,),daemon=True).start()
def idle():
 while True:
  time.sleep(5)
  if cache and memory_free()<2300 and (not library.queue or memory_free()<900 or not library.enabled):
   with decode_lock:
    while cache and memory_free()<2850:cache.pop(next(iter(cache)))
  if time.monotonic()-ml.last>180 and (ml.proc or ml.model) and not busy.locked():
   with ml.lock:ml.release()
roll_picks={}
lane_pool=ThreadPoolExecutor(2)
fast_ui=ThreadPoolExecutor(3)
incoming=queue.Queue()
def read():
 for s in sys.stdin:
  try:
   msg=json.loads(s)
   if msg.get('op')=='loadDirectory':scan_ticket[0]=msg.get('scanKey')
   incoming.put(msg)
  except ValueError:pass
 incoming.put(None)
if __name__=='__main__':
 def defer_background():
  if busy.locked():return '等待输出完成'
  if not requests.empty():return '优先处理当前帧'
  # Reuse an already decoded negative even when a fresh LibRaw decode
  # would compete with another application for the remaining memory.
  with library.lock:
   front=next(iter(library.queue.values()),None)
  required=(900 if front and front[1] in cache else 1400) if library.limit<=3072 else 2400
  if memory_free()<required:return '等待可用内存'
  return ''
 library.launch(build_preview,defer_background)
 for fn in [previewloop,idle,read]:threading.Thread(target=fn,daemon=True).start()
 while (q:=incoming.get()) is not None:
  try:handle(q)
  except Exception as e:emit(error=log(e))

