"""Read-only local photo sources, including Windows removable drives."""
import ctypes,os
from pathlib import Path

def source(root,removable):
 dcim=root/'DCIM'
 target=dcim if dcim.is_dir() else root
 return dict(path=str(target),drive=str(root),card=target!=root,removable=removable)

def roots(emit):
 k=ctypes.windll.kernel32
 mask=k.GetLogicalDrives()
 devices=[]
 for i in range(26):
  if not mask&(1<<i):continue
  root=Path(chr(65+i)+':\\')
  kind=k.GetDriveTypeW(str(root))
  if kind not in (2,3) or not root.is_dir():continue
  try:devices.append(source(root,kind==2))
  except OSError:continue
 places=[]
 for name,num in [('图片',39),('桌面',16),('文档',5)]:
  buf=ctypes.create_unicode_buffer(260)
  if ctypes.windll.shell32.SHGetFolderPathW(None,num,None,0,buf)==0:
   places.append(dict(name=name,path=buf.value))
 emit(devices=devices,places=places)

def list_folder(q,ext,emit):
 try:
  p=Path(q['path']).absolute()
  folders=[];count=0
  with os.scandir(p) as scan:
   for item in scan:
    if item.name.startswith(('.','$')):continue
    try:
     if item.is_dir(follow_symlinks=False):
      if not item.stat(follow_symlinks=False).st_file_attributes&6:folders.append(item.name)
     elif item.is_file(follow_symlinks=False) and Path(item.name).suffix[1:].lower() in ext:count+=1
    except OSError:continue
  emit(browser=dict(path=str(p),parent=str(p.parent),folders=sorted(folders,key=str.casefold),count=count),browseKey=q['key'])
 except OSError:emit(browseError='文件夹不可用或存储卡已移除',browseKey=q['key'])

def photos(p,deep,ext):
 if not deep:
  with os.scandir(p) as scan:
   names=[f.name for f in scan if not f.name.startswith(('.','$')) and Path(f.name).suffix[1:].lower() in ext and f.is_file(follow_symlinks=False)]
  for name in sorted(names,key=str.casefold):yield Path(p)/name
  return
 for base,dirs,files in os.walk(p,followlinks=False):
  dirs[:]=sorted(d for d in dirs if not d.startswith(('.','$')) and not os.path.isjunction(os.path.join(base,d)))
  for name in sorted(files,key=str.casefold):
   if not name.startswith('.') and Path(name).suffix[1:].lower() in ext:yield Path(base)/name

def scan(q,ext,incoming,emit,valid=lambda:True):
 token=q.get('scanKey')
 try:
  files=[]
  root=Path(q['path'])
  # A browser selection always names one folder, including a card's DCIM root.
  for f in photos(root,False,ext):
   if not valid():return
   files.append(f)
  if not valid():return
  if files:incoming.put(dict(op='scanned',files=files,origin=q['path'],scanKey=token))
  else:emit(scanFailed='本层没有可读照片',scanKey=token)
 except OSError:
  if valid():emit(scanFailed='无法读取该文件夹，请检查存储卡',scanKey=token)
