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
def project_mask(raster,size,geometry_key,w,h,patch):
 # Map destination pixel centres through the native crop exactly once.
 # The detector plane is scaled, never independently rounded and cropped.
 rotation,flip,ratio,crop,cx,cy=geometry_key
 W,H=size
 if rotation:raster=np.rot90(raster,-rotation)
 if rotation%2:W,H=H,W
 if flip:raster=raster[:,::-1]
 left,top,cw,ch=crop_rect(W,H,dict(ratio=ratio,crop=crop,cx=cx,cy=cy))
 if patch:
  u,v,x,y,n=patch
  left+=x*cw/u;top+=y*ch/v
  cw*=min(n,u-x)/u;ch*=min(n,v-y)/v
 sx,sy=raster.shape[1]/W,raster.shape[0]/H
 dx,dy=cw*sx/w,ch*sy/h
 matrix=np.float64([[dx,0,left*sx+dx*.5-.5],[0,dy,top*sy+dy*.5-.5]])
 return cv2.warpAffine(raster,matrix,(w,h),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE).astype('float32')/255

def semantic_plane(f,key,typ,geom,w,h,patch,soft,level):
 raster=darkroom.semantic(f,key,typ)
 z=project_mask(raster,darkroom.source_sizes[key],geom,w,h,patch)
 radius=min(patch[:2]) if patch else min(w,h)
 if soft>.02:z=darkroom.soft_blur(z,radius*soft*.009)
 return smooth((z-level)*1.28+.5)
cached_plane=lru_cache(6)(semantic_plane)

def aligned_gain(aux,w,h):
 g=aux['rawGain']
 return g if g.shape==(h,w) else cv2.resize(g,(w,h),interpolation=cv2.INTER_LINEAR)
def geom_key(d):
 return tuple(d.get(k,0) for k in ('rotation','flip','ratio','crop','cx','cy'))

def reproject_strokes(strokes,aux,d):
 size=darkroom.source_sizes.get(aux.get('_source',(None,None))[1])
 if not size:return strokes
 def window(g):
  r,flip,ratio,crop,cx,cy=g
  W,H=size[::-1] if r%2 else size
  x,y,w,h=crop_rect(W,H,dict(ratio=ratio,crop=crop,cx=cx,cy=cy))
  return W,H,x,y,w,h
 now=geom_key(d)
 W,H,x,y,w,h=window(now)
 out=[]
 for stroke in strokes:
  old=stroke.get('geo')
  if not old or tuple(old)==now:
   out.append(stroke);continue
  U,V,l,t,a,b=window(old)
  def point(u,v):
   u,v=(l+u*a)/U,(t+v*b)/V
   if old[1]:u=1-u
   for _ in range((now[0]-old[0])%4):u,v=1-v,u
   if now[1]:u=1-u
   return [(u*W-x)/w,(v*H-y)/h]
  out.append({**stroke,'r':stroke['r']*min(a,b)/min(w,h),'pts':[point(*pt) for pt in stroke['pts']]})
 return out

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
  geom=geom_key(d)
  plane=cached_plane if w*h<=7000000 else semantic_plane
  z=plane(*aux['_source'],typ,geom,w,h,patch,soft,level)
 elif typ=='sky':
  if 'semanticskymatte' not in aux:raise ValueError('该文件无 Apple 天空蒙版，请改用线性渐变')
  size=darkroom.source_sizes.get(aux['_source'][1])
  sky=aux['semanticskymatte']
  z=project_mask(sky,size,geom_key(d),w,h,patch) if size and sky.dtype==np.uint8 else map_to(sky,d,w,h,patch)
 elif typ=='gain':
  if aux.get('rawGain') is not None:g=aligned_gain(aux,w,h)*.5
  elif 'hdrgainmap' in aux:g=map_to(aux['hdrgainmap'],d,w,h,patch)
  else:raise ValueError('此照片没有可用的增益图')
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
   z=darkroom.painted(w,h,reproject_strokes(m['strokes'],aux,d),m.get('soft',45),patch)[0]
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
def finish(a,d,aux,view=-1,patch=None,hdr=False,preview=None,stage=None):
 layers=d.get('masks',[])
 # Immutable prefix snapshots are invalidated with the developed base.
 # Never reuse a view overlay, boosted mask or a patch as an ordinary layer.
 needs_luma=any(m.get('type') in ('shade','light','color','brush') or m.get('protect') for m in layers)
 reusable=stage is not None and layers and view==-1 and patch is None and not needs_luma and not any(m.get('boost') for m in layers) and a.nbytes<=44000000
 start=0
 # Heavy/painted masks and gain corrections still have a common pre-HDR
 # surface. A change to display strength or SDR shoulder can reuse it.
 complex_cache=stage is not None and layers and not reusable and view==-1 and patch is None and a.nbytes<=44000000
 prior=stage.get('local_snapshot') if complex_cache else None
 cached_local=prior is not None and prior[0]==layers and prior[1]==bool(d.get('hdr'))
 if reusable:
  previous=stage.get('layers',())
  for i,params,buf in reversed(previous):
   if layers[:i]==params:
    a[:]=buf;start=i;break
  snapshots=[entry for entry in previous if entry[0]<=start]
 if not start and not cached_local and palette.options(d)[0]:
  if stage is not None and 'palette_frame' in stage:a[:]=stage['palette_frame']
  else:
   palette.apply_styles(a,d,aux,patch)
   if stage is not None and a.nbytes<=44000000:stage['palette_frame']=a.copy()
 if not layers and not d.get('hdr') and not hdr:return a,None
 h,w=a.shape[:2]
 y=luminance(a).astype('float32')/65535 if needs_luma and not cached_local else np.broadcast_to(np.float32(0),(h,w))
 overlay=None;adjust=None
 if cached_local:a[:]=prior[2];adjust=prior[3]
 elif layers:
  for i,m in enumerate(layers):
   if i<start or m.get('disabled'):continue
   z=mask(m,y,aux,d,patch,a)
   # Positive and negative brush strokes refine a selection even on automatic masks.
   if m.get('touches'):
    brush=dict(type='brush',soft=m.get('brushSoft',40),strokes=m['touches'])
    if any('flow' in s for s in m['touches']):
     paint,cov=darkroom.painted(w,h,reproject_strokes(m['touches'],aux,d),m.get('brushSoft',40),patch)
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
   if reusable and i>=len(layers)-2:
    snapshots.append((i+1,layers[:i+1],a.copy()))
  if reusable:stage['layers']=snapshots[-2:]
  if complex_cache:stage['local_snapshot']=(layers,bool(d.get('hdr')),a.copy(),adjust)
 gain=None
 if d.get('hdr') or hdr:
  peak=float(aux.get('headroom',1))
  if aux.get('rawGain') is not None:
   gain=aligned_gain(aux,w,h)*np.float32(d.get('strength',100)*.01)
  elif peak>1 and 'hdrgainmap' in aux and not d.get('synthetic'):
   table=np.log2(1+(peak-1)*srgb_decode(np.arange(256,dtype=np.float32)/255))*d.get('strength',100)*.01
   if aux.get('ultra'):table=np.arange(256,dtype=np.float32)*(math.log2(peak)/255*d.get('strength',100)*.01)
   gain=map_to(aux['hdrgainmap'],d,w,h,patch,table)
   if aux.get('pq'):gain=gain*(d.get('strength',100)*.01)
  else:
   y=luminance(a).astype('float32')/65535
   gain=smooth((y-.42)/.56)*d.get('headroom',1.5)*d.get('strength',100)*.01
  np.clip(gain,0,4,out=gain)
  # Compression only affects SDR representation. HDR output uses a separate boost.
  amount=d.get('compress',0 if 'rawGain' in aux else 42)*.01
  fill=d.get('fill',0 if 'rawGain' in aux else 18)*.01
  if amount or fill:local(a,gain,1,amount,fill)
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


