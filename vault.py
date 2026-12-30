"""Luma's expendable local preview library. No edit records or source files live here."""
import os,time,threading,hashlib,json,uuid,shutil,re,zlib
from pathlib import Path
import numpy as np

M=1024**2
FORMAT='LumaPreview/4-linearP3-blend'
HEADER=8192
ENTRY=re.compile(r'[a-f0-9]{40}\.lvp\Z')

def atomic_json(path,obj):
 tmp=path.with_name(path.name+'.'+uuid.uuid4().hex+'.part')
 try:
  tmp.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')),'utf8')
  os.replace(tmp,path)
 finally:tmp.unlink(missing_ok=True)

def spec(k,d,limit):
 # The linear master is independent of every downstream colour and local operation.
 geom=[d.get(x) or 0 for x in ('rotation','flip','ratio','crop','cx','cy')]
 return hashlib.sha256(json.dumps([FORMAT,k,geom,limit],separators=(',',':')).encode()).hexdigest()[:40]

def crc(buf):return zlib.crc32(memoryview(buf).cast('B'))

class Library:
 def __init__(self,home,notify):
  self.home=Path(home);self.notify=notify
  self.settings=self.home/'preview-preferences.json'
  self.lock=threading.RLock();self.change=threading.Lock()
  self.base=self.home/'RawPreviews'
  self.path=self.base;self.cap=16;self.enabled=True
  self.queue={};self.active=None;self.done=0;self.missed=0;self.total=0;self.used=0;self.count=0
  self.hits=0;self.built=0;self.limit=3072;self.err='';self.epoch=0
  self.last_report=0;self.stopping=False
  self.ready=threading.Event();self.waiting=''
  try:
   cfg=json.loads(self.settings.read_text('utf8'))
   self.cap=max(1,min(512,int(cfg.get('cap',16))))
   self.enabled=bool(cfg.get('enabled',True))
   self.path=Path(cfg['path'])
  except (OSError,ValueError,TypeError,KeyError):pass
  try:self.prepare(self.path)
  except (OSError,ValueError):
   self.err='预览位置不可用，请更换文件夹'
 def prepare(self,path):
  if not path.is_absolute():raise OSError('Choose a local directory')
  path.mkdir(parents=True,exist_ok=True)
  marker=path/'.luma-preview-library'
  if not marker.exists():
   if any(path.iterdir()):raise OSError('Choose a dedicated folder')
   marker.write_text('Luma RAW Preview Library','ascii')
  if marker.read_text('ascii')!='Luma RAW Preview Library':raise OSError('Unknown location')
 def start(self,make,blocked):
  self.make=make;self.blocked=blocked
  threading.Thread(target=self.worker,name='raw library',daemon=True).start()
 def status(self,force=False):
  if not force and time.monotonic()-self.last_report<.38:return
  self.last_report=time.monotonic()
  self.notify(vault=dict(path=str(self.path),enabled=self.enabled,cap=self.cap,bytes=self.used,entries=self.count,hits=self.hits,built=self.built,total=self.total,done=self.done,missing=self.missed,pending=len(self.queue)+int(self.active is not None),error=self.err,waiting=self.waiting))
 def list(self,path):
  try:
   if (path/'.luma-preview-library').read_text('ascii')!='Luma RAW Preview Library':return []
  except (OSError,ValueError):return []
  rows=[]
  for f in path.glob('*.lvp'):
   try:
    if ENTRY.fullmatch(f.name) and not f.is_symlink() and f.is_file():
     s=f.stat();rows.append((s.st_mtime,s.st_size,f))
   except OSError:pass
  return sorted(rows)
 def trim(self,reserve=0,clear=False):
  # Only managed files matching the library format are candidates for removal.
  rows=self.list(self.path);self.used=sum(r[1] for r in rows);self.count=len(rows)
  target=0 if clear else max(0,self.cap*1024*M-reserve)
  for _,n,f in rows:
   if self.used<=target:break
   try:f.unlink();self.used-=n;self.count-=1
   except OSError:continue
 def configure(self,q):
  with self.change:
   try:
    cap=max(1,min(512,int(q.get('cap',self.cap))))
    enabled=bool(q.get('enabled',self.enabled))
    path=self.base if q.get('resetPath') else Path(q['paths'][0])/'Luma RAW Previews' if q.get('paths') else self.path
    if path==self.path/'Luma RAW Previews':path=self.path
    self.prepare(path)
    with self.lock:
     atomic_json(self.settings,dict(path=str(path),cap=cap,enabled=enabled))
     self.epoch+=1;self.err='';self.cap=cap;self.enabled=enabled;self.path=path
     if q.get('clear'):
      self.queue.clear();self.done=self.total=self.missed=0
      self.save_queue()
     self.trim(clear=q.get('clear'))
     if self.active and not q.get('clear'):
      self.queue[self.active[0]]=self.active[:-1]
     self.save_queue()
    self.ready.set()
   except (ValueError,OSError) as exc:self.err='无法设置预览库，请选择有写入权限的位置'
   self.status(True)
 def save_queue(self):
  # One journal per process. Interrupted builds are picked up by the next launch.
  try:
   jobs=list(self.queue.values())
   if self.active is not None and self.active[-1]==self.epoch:jobs.append(self.active[:-1])
   if jobs:atomic_json(self.journal,jobs)
   else:self.journal.unlink(missing_ok=True)
  except OSError:self.err='无法记录后台队列'
 def enqueue(self,items,limit=None):
  size=limit or self.limit
  with self.lock:
   if not self.queue and not self.active:self.done=self.total=self.missed=0
   for k,f,d in items:
    if not self.enabled:break
    geom={n:d[n] for n in ('crop','rotation','flip','ratio','cx','cy') if d.get(n)}
    key=spec(k,geom,size)
    if key in self.queue or (self.active and key==self.active[0] and self.active[-1]==self.epoch):continue
    if (self.path/(key+'.lvp')).is_file():continue
    self.queue[key]=(key,k,str(f),geom,size)
    self.total+=1
   self.save_queue();self.ready.set()
  self.status(not self.queue)
 def launch(self,make,blocked):
  self.journal=self.home/('raw-queue-'+str(os.getpid())+'.json')
  try:import psutil
  except ImportError:psutil=None
  for f in self.home.glob('raw-queue-*.json'):
   try:
    pid=int(f.stem.split('-')[-1])
    if pid!=os.getpid() and psutil and psutil.pid_exists(pid):continue
    for key,k,name,g,limit in json.loads(f.read_text('utf8')):
     if spec(k,g,limit)==key:self.queue[key]=(key,k,name,g,limit)
    self.save_queue()
    if f!=self.journal:f.unlink(missing_ok=True)
   except (ValueError,TypeError,AttributeError,OSError):pass
  self.total=len(self.queue)
  self.start(make,blocked)
 def read(self,k,d,limit,linear=True,view=True):
  key=spec(k,d,limit);f=self.path/(key+'.lvp')
  if f.is_symlink():return
  try:
   with f.open('rb') as fp:
    h=json.loads(fp.read(HEADER).rstrip(b'\0'))
    H,W=h['shape'];n=H*W
    if not (len(h['cal'])==2 and all(isinstance(v,(float,int)) for v in h['cal']) and len(h['size'])==2 and isinstance(h['exif'],str) and isinstance(h['peakEV'],(float,int))):raise ValueError()
    if not(0<n<=13510000 and 0<max(H,W)<=4608 and h['version']==FORMAT and h['key']==key and h['id']==k and os.fstat(fp.fileno()).st_size==HEADER+n*14):raise ValueError()
    bits=raw=None
    if linear:
     raw=np.fromfile(fp,dtype='<u2',count=n*3).reshape(H,W,3)
     if crc(raw)!=h['rawCRC']:raise ValueError()
    if view:
     fp.seek(HEADER+6*n)
     bits=np.fromfile(fp,dtype='<u2',count=n*4).reshape(H,W,4)
     if crc(bits)!=h['viewCRC']:raise ValueError()
   try:os.utime(f,None)
   except OSError:pass
   self.hits+=1
   if self.hits==1 or self.hits%6==0:self.status()
   return h,raw,bits
  except FileNotFoundError:return
  except (KeyError,ValueError,TypeError,OverflowError):
   # A truncated frame must never become an edit source.
   try:f.unlink(missing_ok=True)
   except OSError:pass
  except OSError:return
 def put(self,key,k,a,rgba,info,epoch):
  base=self.path
  if self.stopping or not self.enabled or epoch!=self.epoch:return False
  name=base/(key+'.lvp');tmp=base/(key+'.'+uuid.uuid4().hex+'.part')
  if name.exists():return True
  h=dict(info,version=FORMAT,key=key,id=k,shape=a.shape[:2],rawCRC=crc(a),viewCRC=crc(rgba))
  header=json.dumps(h,ensure_ascii=False,separators=(',',':')).encode()
  need=HEADER+a.nbytes+rgba.nbytes
  if len(header)>HEADER:raise ValueError('metadata')
  try:
   with self.lock:
    if epoch!=self.epoch:return False
    if (base/'.luma-preview-library').read_text('ascii')!='Luma RAW Preview Library':raise OSError('Unknown location')
    self.trim(need)
    if self.used+need>self.cap*1024*M or shutil.disk_usage(base).free<need+1024*M:raise OSError('preview space')
   with tmp.open('xb') as fp:
    fp.write(header.ljust(HEADER,b'\0'));a.tofile(fp);rgba.tofile(fp)
   with self.lock:
    if epoch!=self.epoch or self.stopping:return False
    os.replace(tmp,name);self.built+=1;self.trim()
   return True
  finally:tmp.unlink(missing_ok=True)
 def worker(self):
  try:
   import ctypes
   ctypes.windll.kernel32.SetThreadPriority(ctypes.windll.kernel32.GetCurrentThread(),-1)
   with self.lock:
    self.trim()
    for f in self.path.glob('*.part'):
     if re.fullmatch(r'[0-9a-f]{40}\.[0-9a-f]{32}\.part',f.name) and time.time()-f.stat().st_mtime>86400:f.unlink(missing_ok=True)
  except (AttributeError,OSError):pass
  self.status(True)
  while not self.stopping:
   reason=self.blocked() if self.queue and self.enabled else ''
   if reason!=self.waiting:
    self.waiting=reason;self.status(True)
   if not self.queue or not self.enabled or reason:
    self.ready.wait(.65);self.ready.clear();continue
   with self.lock:
    if not self.queue or not self.enabled or self.stopping:continue
    job=self.queue.pop(next(iter(self.queue)))
    self.active=(*job,self.epoch)
   key,k,name,d,limit=job
   ok=False
   try:
    ok=(self.path/(key+'.lvp')).is_file() or self.make(key,k,Path(name),d,limit,self.active[-1])
   except OSError:self.err='预览写入失败，请检查可用空间和源文件'
   except Exception:self.err='部分预览未完成，打开照片时重试'
   with self.lock:
    if self.active[-1]==self.epoch:
     self.done+=1
     if not ok:self.missed+=1
    # Superseded jobs were moved back into the queue by configure().
    self.active=None
    if not self.queue or self.done%6==0:self.save_queue()
   self.status(not self.queue)
 def close(self):
  self.stopping=True
  with self.lock:self.save_queue()
