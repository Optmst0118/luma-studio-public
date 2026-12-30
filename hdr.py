from photo import *
import darkroom,palette
from functools import lru_cache
def jpeg_gain(f):
 # Single-channel SDR-base JPEGs with a second gain-map JPEG, as written by packhdr.
 import re
 with Image.open(f) as base:
  header=base.info.get('xmp',b'')
  match=re.search(rb'Item:Semantic="GainMap"[^>]*?Item:Length="([0-9]{1,10})"',header)
  if not match or base.getexif().get(274,1)!=1:return {}
  n=int(match[1]);w,h=base.size
 if not 128<n<=min(f.stat().st_size,128*1024**2):return {}
 with open(f,'rb') as fh:
  fh.seek(-n,2);data=fh.read(n)
 with Image.open(BytesIO(data)) as im:
  if im.mode!='L' or im.width>w or im.height>h:return {}
  fields=dict(re.findall(rb'hdrgm:(\w+)="([^"]{1,64})"',im.info.get('xmp',b'')))
  value=float(fields.get(b'GainMapMax',0))
  if not 0<value<=8 or float(fields.get(b'Gamma',1))!=1 or float(fields.get(b'GainMapMin',0))!=0:return {}
  if fields.get(b'BaseRenditionIsHDR',b'False').lower()!=b'false':return {}
  return dict(hdrgainmap=np.array(im),headroom=2**value,ultra=True)
@lru_cache(3)
def maps(f,k):
 return dict(_source=(f,k),**load_maps(f,k))
def load_maps(f,k):
 fp=CACHE/(k+'-pq.npy')
 if fp.is_file():
  plane=np.load(fp,allow_pickle=False)
  return dict(hdrgainmap=plane,headroom=2**float(plane.max()),pq=True)
 if f.suffix.lower() in ('.jpg','.jpeg'):
  try:return jpeg_gain(f)
  except (ValueError,OSError,OverflowError,Image.DecompressionBombError):return {}
 if f.suffix.lower() not in ('.heic','.heif'):return {}
 target=CACHE/(k+'-aux.npz')
 if not target.exists():
  temp=target.with_suffix('.'+str(os.getpid())+str(threading.get_ident())+'.npz')
  try:
   subprocess.run([sys.executable,'-X','utf8',str(HOME/'heif_maps.py'),str(f),str(temp)],creationflags=0x08000000,check=True,timeout=45)
   os.replace(temp,target)
  except Exception:return {}
 with np.load(target,allow_pickle=False) as z:return dict(z)
def info(f,k):
 a=maps(f,k)
 return dict(peak=float(a.get('headroom',1)) if 'hdrgainmap' in a else 1,sky='semanticskymatte' in a,ultra=a.get('ultra',False),pq=a.get('pq',False))
def map_to(m,d,w,h,patch,table=None):
 a=geometry(m,d)
 if a.dtype==np.uint8:
  a=cv2.LUT(a,table) if table is not None else a.astype('float32')/255
 if patch:
  u,v,x,y,n=patch
  dx=((np.arange(w,dtype=np.float32)+.5)*min(n,u)/w+x)*(a.shape[1]/u)-.5
  dy=((np.arange(h,dtype=np.float32)+.5)*min(n,v)/h+y)*(a.shape[0]/v)-.5
  r=cv2.remap(a,*np.meshgrid(dx,dy),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
 else:r=cv2.resize(a,(w,h),interpolation=cv2.INTER_LINEAR)
 if r.dtype==np.float32:return r
 return cv2.LUT(r,table) if table is not None else r.astype('float32')/255
def smooth(t):
 t=np.clip(t,0,1);return t*t*(3-2*t)
def srgb_decode(a):return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def srgb_encode(a):return np.where(a<=.0031308,12.92*a,1.055*np.maximum(a,0)**(1/2.4)-.055)
def mask(m,y,aux,d,patch,rgb=None):
 h,w=y.shape
 typ=m['type'];soft=max(.01,m.get('soft',45)*.01);level=m.get('level',50)/100
 X=np.linspace(0,1,w,dtype='float32')[None,:];Y=np.linspace(0,1,h,dtype='float32')[:,None]
 u,v,x,y0=w,h,0,0
 sx=sy=1.
 if patch:
  u,v,x,y0,n=patch
  sx=w/min(n,u);sy=h/min(n,v)
  X=(X*max(0,min(n,u)-1)+x)/max(1,u-1)
  Y=(Y*max(0,min(n,v)-1)+y0)/max(1,v-1)
 if typ in ('face','person','autoSky'):
  raster=darkroom.semantic(*aux['_source'],typ)
  z=map_to(raster,d,w,h,patch)
  if soft>.02:z=darkroom.soft_blur(z,min(w,h)*soft*.009)
  z=smooth((z-level)*1.28+.5)
 elif typ=='sky':
  if 'semanticskymatte' not in aux:raise ValueError('该文件无 Apple 天空蒙版，请改用线性渐变')
  z=map_to(aux['semanticskymatte'],d,w,h,patch)
 elif typ=='gain':
  if 'hdrgainmap' not in aux:raise ValueError('此照片没有可用的增益图')
  g=map_to(aux['hdrgainmap'],d,w,h,patch)
  if aux.get('pq'):g=g/max(.001,math.log2(aux['headroom']))
  z=smooth((g-level)/soft+.5)
 elif typ=='color':
  z=np.zeros_like(y)
  if m.get('sample') is not None and rgb is not None:
   color=np.asarray(m['sample'],dtype='float32')
   for j in range(0,h,128):
    dist=rgb[j:j+128].astype('float32')/65535-color
    diff=np.sqrt(np.mean(dist**2,axis=2))
    z[j:j+128]=smooth((level*.6-diff)/max(.01,soft*.3)+.5)
 elif typ=='light':z=smooth((y-level)/soft+.5)
 elif typ=='shade':z=smooth((level-y)/soft+.5)
 elif typ=='radial':
  R=np.sqrt(((X-m.get('x',50)*.01)*u/min(v,u))**2+((Y-m.get('y',50)*.01)*v/min(v,u))**2)
  z=smooth((level-R)/soft+.5)
 elif typ=='brush':
  if any('flow' in stroke for stroke in m.get('strokes',[])):
   z=darkroom.painted(w,h,m['strokes'],m.get('soft',45),patch)[0]
  else:
   if patch:
    # Rasterize the same geometry before cropping so strokes crossing an
    # inspection boundary retain their feather and endpoints.
    z=mask({**m,'invert':False},np.broadcast_to(np.float32(0),(v,u)),aux,d,None)
    z=cv2.resize(z[y0:y0+n,x:x+n],(w,h))
    return 1-z if m.get('invert') else z
   z=np.zeros_like(y)
   for s in m.get('strokes',[]):
    pts=np.asarray([[(i*u-x)*sx,(j*v-y0)*sy] for i,j in s['pts']],np.int32)
    r=max(1,round(min(u,v)*sx*s['r']/100))
    if len(pts)>1:cv2.polylines(z,[pts],False,s['v'],2*r)
    elif len(pts):cv2.circle(z,pts[0],r,s['v'],-1)
   sigma=max(.6,min(u,v)*sx*soft*.015)
   step=max(1,int(sigma/4))
   if step>1:z=cv2.resize(z,(w//step,h//step),interpolation=cv2.INTER_AREA)
   z=cv2.GaussianBlur(z,(0,0),sigma/step)
   if step>1:z=cv2.resize(z,(w,h))
 else:
  theta=math.radians(m.get('angle',0))
  z=smooth((level-.5-(Y-.5)*math.cos(theta)-(X-.5)*math.sin(theta))/soft+.5)
 return 1-z if m.get('invert') else z
def luminance(a):return cv2.transform(a,np.float32([[.2289746,.6917385,.0792869]]))
dll.local.argtypes=[ctypes.c_void_p,ctypes.c_void_p,ctypes.c_size_t,ctypes.c_uint32]+[ctypes.c_float]*3
dll.local.restype=None
def local(a,w,mode,x=0,y=0,z=0):
 if a.dtype!=np.uint16 or not a.flags.c_contiguous or a.shape!=(*w.shape,3) or w.ndim!=2:raise ValueError("Invalid RGB buffer")
 w=np.ascontiguousarray(w,dtype=np.float32)
 dll.local(a.ctypes.data,w.ctypes.data,w.size,mode,x,y,z)
def finish(a,d,aux,view=-1,patch=None,hdr=False,preview=None):
 if palette.options(d)[0]:palette.apply_styles(a,d,aux,patch)
 layers=d.get('masks',[])
 if not layers and not d.get('hdr') and not hdr:return a,None
 h,w=a.shape[:2]
 y=luminance(a).astype('float32')/65535
 overlay=None;adjust=None
 if layers:
  for i,m in enumerate(layers):
   if m.get('disabled'):continue
   z=mask(m,y,aux,d,patch,a)
   # Positive and negative brush strokes refine a selection even on automatic masks.
   if m.get('touches'):
    brush=dict(type='brush',soft=m.get('brushSoft',40),strokes=m['touches'])
    if any('flow' in s for s in m['touches']):
     paint,cov=darkroom.painted(w,h,m['touches'],m.get('brushSoft',40),patch)
    else:
     paint=mask(brush,y,aux,d,patch)
     cov=mask({**brush,'strokes':[{**s,'v':1} for s in m['touches']]},y,aux,d,patch)
    z=z*(1-cov)+paint
   if m.get('opacity',100)!=100:z=z*(m['opacity']/100)
   if m.get('protect'):
    z=z*smooth((1-y)/.32)
   if view==i:overlay=z
   if d.get('hdr') and m.get('boost'):
    if adjust is None:adjust=np.zeros_like(y)
    cv2.scaleAdd(z,float(m['boost']),adjust,dst=adjust)
   ev=m.get('ev',0);temp=m.get('warm',0)*.002; sat=m.get('sat',0)*.01
   if any(m.get(c) for c in ['mid','high','shadow','clarity','sharp','noise']):
    sub=process(a,{c:m.get(c,0) for c in ['mid','high','shadow','clarity','sharp','noise']},True)
    for r in range(0,h,128):
     p=a[r:r+128];p[:]=np.clip(p+(sub[r:r+128].astype('float32')-p)*z[r:r+128,:,None]+.5,0,65535).astype('uint16')
    del sub
   darkroom.retouch(a,z,m,patch)
   if ev or temp or sat:local(a,z,0,2**(ev/2.2),temp,sat)
  if d.get('synthetic') or float(aux.get('headroom',1))<=1 or 'hdrgainmap' not in aux:
   y=luminance(a).astype('float32')/65535
 gain=None
 if d.get('hdr') or hdr:
  peak=float(aux.get('headroom',1))
  if peak>1 and 'hdrgainmap' in aux and not d.get('synthetic'):
   table=np.log2(1+(peak-1)*srgb_decode(np.arange(256,dtype=np.float32)/255))*d.get('strength',100)*.01
   if aux.get('ultra'):table=np.arange(256,dtype=np.float32)*(math.log2(peak)/255*d.get('strength',100)*.01)
   gain=map_to(aux['hdrgainmap'],d,w,h,patch,table)
   if aux.get('pq'):gain=gain*(d.get('strength',100)*.01)
  else:
   gain=smooth((y-.42)/.56)*d.get('headroom',1.5)*d.get('strength',100)*.01
  np.clip(gain,0,4,out=gain)
  # Compression only affects SDR representation. HDR output uses a separate boost.
  amount=d.get('compress',42)*.01
  fill=d.get('fill',18)*.01
  local(a,gain,1,amount,fill)
  if adjust is not None:
   gain+=adjust;np.clip(gain,0,4,out=gain)
  if view==-2:overlay=np.minimum(gain/2,1.)
 if overlay is not None:
  if preview is not None:preview(a)
  local(a,overlay,2)
 return a,gain
def save_hdr(a,gain,p,fmt,quality,exif=b'',date=None):
 if gain is None or gain.max()<.02:raise ValueError('请先启用 HDR，增加增益强度或调整高光范围')
 peak=float(gain.max())
 if fmt=='pq':
  from pq import toheic
  return toheic(a,gain,p,quality,exif)
 if fmt=='linear':
  w=tifffile.memmap(p,shape=a.shape,dtype='float32',photometric='rgb',metadata=None,datetime=date,iccprofile=LINEAR,description='Linear Display P3 / D65, 1.0 = SDR white, scene values may exceed 1')
  for y in range(0,len(a),160):
   w[y:y+160]=srgb_decode(a[y:y+160].astype('float32')/65535)*np.exp2(gain[y:y+160,:,None])
  w.flush();del w;return
 with tempfile.TemporaryDirectory(dir=CACHE) as path:
  sdr=Path(path)/'base.jpg';gm=Path(path)/'gain.jpg'
  Image.fromarray(cv2.convertScaleAbs(a,alpha=1/257)).save(sdr,format='JPEG',quality=quality,subsampling=0,icc_profile=P3,exif=exif)
  g=cv2.resize(gain,((a.shape[1]+1)//2,(a.shape[0]+1)//2),interpolation=cv2.INTER_AREA)
  Image.fromarray((g*255/peak+.5).clip(0,255).astype('uint8')).save(gm,quality=96)
  subprocess.run([str(HOME/'packhdr.exe'),str(sdr),str(gm),str(peak),str(p)],creationflags=0x08000000,check=True)
import tempfile


