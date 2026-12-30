"""Local film rolls. Files become visible only after a complete, verified copy."""
import ctypes, os, re, shutil, uuid, filecmp, time
from pathlib import Path
from photo import EXT, RAW, ident
from scene import genkey

def root():
 buf=ctypes.create_unicode_buffer(32768)
 if ctypes.windll.shell32.SHGetFolderPathW(None,39,None,0,buf)!=0 or not buf.value:
  raise OSError('无法定位图片文件夹')
 p=Path(buf.value).resolve()/'相机导入'
 p.mkdir(exist_ok=True)
 if p.is_symlink() or p.is_junction() or not p.is_dir():raise ValueError('相机导入目录不可用')
 return p

def directory(name,create=False):
 p=root()
 if (not name or name!=name.strip() or name.startswith(('.','$')) or name.endswith('.') or
     re.search(r'[\\/:*?"<>|\x00-\x1f]',name) or Path(name).is_reserved() or len(name)>160):
  raise ValueError('请使用有效的胶卷名称')
 folder=p/name
 if create:folder.mkdir()
 if (not folder.is_dir() or folder.is_symlink() or folder.is_junction() or
     folder.resolve().parent!=p):raise ValueError('胶卷不存在或不可用')
 return folder

def order_key(folder):
 return 'order:'+str(Path(folder)).casefold()

def ordered_files(files,order):
 if not order:return files
 rank={name.casefold():i for i,name in enumerate(order)}
 return sorted(files,key=lambda f:rank.get(f.name.casefold(),len(rank)))

def frame_files(folder):
 return sorted((f for f in folder.iterdir() if f.suffix[1:].lower() in EXT and not f.name.startswith('.') and not f.is_symlink() and f.is_file()),key=lambda f:f.name.casefold())

def library(emit,created=None,state=None):
 try:
  p=root();rows=[]
  with os.scandir(p) as folders:
   for item in folders:
    try:
     if item.name.startswith(('.','$')) or not item.is_dir(follow_symlinks=False) or item.stat(follow_symlinks=False).st_file_attributes&1030:continue
     rows.append(dict(name=item.name,path=item.path,modified=item.stat().st_mtime_ns,stockLook=(state or {}).get('stock:'+str(item.path).casefold())))
    except OSError:continue
  rows.sort(key=lambda i:i['modified'],reverse=True)
  global index_generation
  with index_guard:
   index_generation+=1;generation=index_generation
   with lane_lock:lane_catalog.clear();lane_active.clear()
   emit(rollList=rows,rollRoot=str(p),generation=generation,rollCreated=created)
   for item in rows:index_pool.submit(describe,item,generation,emit,(state or {}).get(order_key(item['path'])))
 except Exception as e:emit(rollError=str(e))

def on_card(f):
 if f.is_symlink() or f.resolve()!=f.absolute():return False
 drive=Path(f.anchor)
 return ctypes.windll.kernel32.GetDriveTypeW(str(drive))==2 or f.is_relative_to(drive/'DCIM')

def archive(source,key,folder,cancel,splice=False,paired_stem=None):
 if ident(source)!=key or source.is_symlink() or not source.is_file():raise ValueError('原片已更改或不可用')
 if source.resolve().parent==folder:raise ValueError('照片已在此胶卷内')
 before=source.stat()
 tmp=folder/('.luma-'+uuid.uuid4().hex+'.part')
 try:
  with source.open('rb') as reader,tmp.open('xb') as writer:
   while chunk:=reader.read(4*1024*1024):
    if cancel.is_set():raise InterruptedError()
    writer.write(chunk)
   writer.flush();os.fsync(writer.fileno())
  if not before.st_size or ident(source)!=key or not filecmp.cmp(source,tmp,shallow=False):
   raise OSError('原片与副本不一致')
  os.utime(tmp,ns=(before.st_atime_ns,before.st_mtime_ns))
  if cancel.is_set():raise InterruptedError()
  n=1
  while True:
   stem=paired_stem or source.stem
   dst=folder/(stem+source.suffix if n==1 else f'{stem} ({n}){source.suffix}')
   try:
    # On Windows rename is atomic within this folder and never replaces an existing name.
    tmp.rename(dst);return dst
   except FileExistsError:
    if splice and dst.is_file() and not dst.is_symlink() and filecmp.cmp(tmp,dst,shallow=False):
     raise ValueError('照片已在此胶卷内')
    n+=1
 finally:tmp.unlink(missing_ok=True)

def transfer(q,entries,emit,cancel,busy,state,save):
 links=[];errors=[];removed=0;folder=None;updates=set();last=0
 try:
  folder=directory(q['name'],q.get('create') is True)
  splice=q.get('splice') is True
  move=not splice and q.get('move') is True and q.get('confirmed') is True
  order=order_key(folder)
  sequence=[f.name for f in ordered_files(frame_files(folder),state.get(order))] if entries else []
  names=pair_names(entries,sequence,folder,splice) if q.get('pairs') else {}
  edits=q.get('edits',{}) if splice else {}
  if move and not all(on_card(f) for key,f in entries):raise ValueError('仅允许从相机卡移动照片')
  for i,(key,f) in enumerate(entries):
   if cancel.is_set():break
   if not i or i+1==len(entries) or time.monotonic()-last>.065:
    last=time.monotonic();emit(rollProgress=i,total=len(entries),filename=f.name)
   try:
    dest=archive(f,key,folder,cancel,splice,names.get(f));new=ident(dest)
    sequence.append(dest.name);links.append([key,new,str(dest)])
    keys=[]
    for prefix in ('','snaps-','lock-'):
     if prefix+key in state:
      state[prefix+new]=state[prefix+key];keys.append(prefix+new)
    if isinstance(edits.get(key),dict):
     state[new]=edits[key];keys.append(new)
    if keys:
     if move:save(keys)
     else:
      updates.update(keys)
      if len(updates)>=128:save(updates);updates.clear()
    opts=state.get(new,{})
    if opts.get('model',-1)>=0:
     src=genkey(key,opts);cache=genkey(new,opts)
     if src.exists() and not cache.exists():
      try:os.link(src,cache)
      except OSError:pass
    if move and not cancel.is_set():
     if not on_card(f) or ident(f)!=key or dest.resolve().parent!=folder or ident(dest)!=new:
      raise OSError('已保留卡上原件')
     f.unlink();removed+=1
   except InterruptedError:break
   except Exception as e:errors.append(f.name+' · '+str(e))
 except FileExistsError:errors.append('已有同名胶卷，请选择已有胶卷')
 except Exception as e:errors.append(str(e))
 finally:
  if links:
   state[order]=sequence
   try:save([order,*updates])
   except Exception as e:errors.append('未能保存底片顺序 · '+str(e))
  cancelled=cancel.is_set()
  try:emit(rollDone=True,links=links,removed=removed,issues=errors,cancelled=cancelled,folder=str(folder or ''),created=bool(folder and q.get('create')))
  finally:busy.release()
  library(emit,state=state)

# Scan once per change. Read EXIF on a small background pool, away from the editor.
import datetime,sqlite3,threading,concurrent.futures
import naming
from photo import CACHE,thumb,jpg
index_pool=concurrent.futures.ThreadPoolExecutor(2,thread_name_prefix='album')
date_pool=concurrent.futures.ThreadPoolExecutor(1,thread_name_prefix='capture')
index_generation=0
index_guard=threading.Lock()

merge_pairs=False
def exposure_pairs(frames):
 groups={}
 for f in frames:
  ext=f.suffix[1:].lower()
  if ext not in RAW and ext not in ('jpg','jpeg','jfif','jpe'):continue
  key=(f.parent,f.stem.lower())
  groups.setdefault(key,[]).append(f)
 for duo in groups.values():
  raw=[f for f in duo if f.suffix[1:].lower() in RAW]
  if len(duo)==2 and len(raw)==1:
   yield raw[0],next(f for f in duo if f!=raw[0])

def pair_names(entries,sequence,folder,splice):
 # Reserve one shared stem for both originals even if only one extension collides.
 occupied={Path(name).stem.casefold() for name in sequence}
 names={}
 for raw,jpg in exposure_pairs(f for _,f in entries):
  stem=raw.stem
  if splice and stem.casefold() in occupied:
   # Keep the existing duplicate check when the very same originals are dropped twice.
   if all((folder/f.name).is_file() and not (folder/f.name).is_symlink() and filecmp.cmp(f,folder/f.name,shallow=False) for f in (raw,jpg)):continue
  index=1
  while stem.casefold() in occupied:
   index+=1;stem=f'{raw.stem} ({index})'
  names[raw]=names[jpg]=stem;occupied.add(stem.casefold())
 return names

def paired_frames(frames):
 pair={jpg:raw for raw,jpg in exposure_pairs(frames)}
 return list(dict.fromkeys(pair.get(f,f) for f in frames))

def describe(folder,generation,emit,order=None):
 if generation!=index_generation:return
 try:
  p=directory(folder['name'])
  files=ordered_files(frame_files(p),order)
  if merge_pairs:files=paired_frames(files)
  index_frames(folder,files,generation)
  if not files:
   emit(albumInfo=folder['path'],generation=generation,count=0,cover='',dates=[]);return
  # A roll is navigable before even its first HEIC or RAW thumbnail decodes.
  emit(albumInfo=folder['path'],generation=generation,count=len(files),unavailable=False)
  cover=''
  for f in files[:8]:
   try:
    key=ident(f);dest=CACHE/(key+'-hd.jpg')
    if not dest.exists():jpg(thumb(f),dest,91)
    cover=key;break
   except Exception:continue
  emit(albumInfo=folder['path'],generation=generation,cover=cover,unavailable=False)
  if generation==index_generation:date_pool.submit(describe_dates,folder,files,generation,emit)
 except Exception:emit(albumInfo=folder['path'],generation=generation,unavailable=True)

def describe_dates(folder,files,generation,emit):
 if generation!=index_generation:return
 fallback=None
 try:
  db=sqlite3.connect(CACHE/'catalog-dates.sqlite',timeout=6)
  try:
   db.execute('CREATE TABLE IF NOT EXISTS capture (id TEXT PRIMARY KEY, day TEXT NOT NULL)')
   dates=[];pending=[]
   for f in files:
    if generation!=index_generation:return
    try:
     k=ident(f)
     if fallback is None:fallback=datetime.date.fromtimestamp(f.stat().st_mtime).isoformat()
     row=db.execute('SELECT day FROM capture WHERE id=?',(k,)).fetchone()
     if row is not None:day=row[0]
     else:
      date=naming.capture(f)
      day=date.date().isoformat() if date else ''
      pending.append((k,day))
      if len(pending)>=64:
       with db:db.executemany('INSERT OR REPLACE INTO capture VALUES(?,?)',pending)
       pending=[]
     if day:dates.append(day)
    except (OSError,ValueError,TypeError):continue
   if pending:
    with db:db.executemany('INSERT OR REPLACE INTO capture VALUES(?,?)',pending)
  finally:db.close()
  emit(albumInfo=folder['path'],generation=generation,dates=[min(dates),max(dates)] if dates else [],fileDate=fallback)
 except Exception:emit(albumInfo=folder['path'],generation=generation,dates=[],fileDate=fallback)

def choose_sources(q,emit,thumb_job,buffer):
 try:
  import sources
  names=q['paths']
  if q['op']=='pickRollFolder':names=list(sources.photos(Path(names[0]),False,EXT))
  chosen={}
  for name in names:
   f=Path(name).absolute()
   if f.suffix[1:].lower() in EXT and not f.name.startswith('.') and f.is_file() and not f.is_symlink():
    chosen[ident(f)]=f
  if not chosen:raise ValueError('没有找到可读照片')
  buffer.clear();buffer.update(chosen)
  emit(rollPicked=[dict(id=k,file=str(f),name=f.name,thumb=(CACHE/(k+'-hd.jpg')).exists()) for k,f in chosen.items()],target=q.get('target',''))
  for k,f in list(chosen.items())[:7]:thumb_job(k,f)
 except Exception as e:emit(rollError=str(e))

# Keep only paths and fingerprints in the catalog. Decode a short window per lane.
lane_catalog={}
lane_active={}
lane_lock=threading.Lock()
def index_frames(folder,files,generation):
 with lane_lock:
  if generation==index_generation:lane_catalog[folder['path']]=(generation,files)
def roll_end(q,emit,thumbnail):
 # Only the hovered destination needs a tail frame.
 path,version=q['path'],q['generation']
 with lane_lock:
  item=lane_catalog.get(path)
  if not item or item[0]!=version or version!=index_generation or not item[1]:return
  frame=item[1][-1]
 try:
  key=ident(frame)
  thumbnail(key,frame,False)
  if version==index_generation and (CACHE/(key+'-hd.jpg')).exists():
   emit(rollEnd=path,key=key,generation=version)
 except OSError:pass

def lane_window(q,emit,thumbnail,workers):
 # Resolve frame identities on the UI executor. Decode only uncached frames on
 # dedicated workers so opening a frame never waits behind a row of RAW files.
 path=q['path'];version=q['generation'];token=q['token']
 with lane_lock:
  item=lane_catalog.get(path)
  if not item or item[0]!=version or version!=index_generation or lane_active.get(path,-1)>token:return
  frames=item[1];lane_active[path]=token
 def current():return version==index_generation and lane_active.get(path)==token
 start=max(0,int(q['start']));stop=min(start+min(128,int(q['length'])),len(frames))
 batch=[];missing=[]
 for i in range(start,stop):
  if not current():return
  try:
   f=frames[i];key=ident(f);dst=CACHE/(key+'-hd.jpg')
   entry=dict(frame=i,key=key,available=dst.exists(),name=f.name)
   if not entry['available']:missing.append((entry,f,dst))
   batch.append(entry)
  except OSError:continue
 if not current():return
 emit(laneImage=path,generation=version,token=token,frames=batch)
 def decode(chunk):
  for entry,f,dst in chunk:
   if not current():break
   thumbnail(entry['key'],f,False)
   if current():emit(laneImage=path,generation=version,token=token,**{**entry,'available':dst.exists(),'failed':not dst.exists()})
 if missing and 'focusFrame' in q:
  pivot=max(start,min(stop-1,int(q['focusFrame'])))
  missing.sort(key=lambda t:abs(t[0]['frame']-pivot))
  for chunk in (missing[::2],missing[1::2]):
   if chunk:workers.submit(decode,chunk)
 elif missing:workers.submit(decode,missing)

# A seam spans the entire roll. Coalesce only when several negatives share a screen pixel.
join_token=0
def join_window(q,emit,thumbnail):
 path=q['path'];version=q['generation'];token=q['token']
 with lane_lock:
  item=lane_catalog.get(path)
  if not item or item[0]!=version or version!=index_generation or not item[1]:return
  files=item[1]
 count=min(len(files),max(1,min(2048,int(q['columns']))));batch=[];missing=[]
 for i in range(count):
  if version!=index_generation or token!=join_token:return
  try:
   f=files[round(i*(len(files)-1)/max(1,count-1))];k=ident(f)
   if (CACHE/(k+'-hd.jpg')).exists():batch.append((i,k))
   else:missing.append((i,k,f))
  except OSError:continue
 if batch:emit(joinFrames=batch,token=token)
 for i,k,f in reversed(missing):
  if version!=index_generation or token!=join_token:return
  try:
   thumbnail(k,f,False)
   if (CACHE/(k+'-hd.jpg')).exists():emit(joinFrames=[(i,k)],token=token)
  except Exception:continue
