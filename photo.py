import os,sys,time,ctypes,math,hashlib,subprocess,json,functools,shutil,threading
from pathlib import Path
HOME=Path(__file__).resolve().parent
sys.path.insert(0,str(HOME/'deps'))
os.environ.setdefault('OMP_NUM_THREADS','4')
import numpy as np,cv2,tifffile,pillow_heif,pillow_avif
from PIL import Image,ImageOps,ImageCms
from io import BytesIO
pillow_heif.register_heif_opener()
cv2.setNumThreads(4)
RAW='arw dng nef cr2 cr3 raf orf rw2 pef srw'.split()
EXT=RAW+'jpg jpeg heic heif tif tiff png webp avif bmp jxl'.split()
CACHE=HOME/'cache';CACHE.mkdir(exist_ok=True)
RR=HOME/'RapidRAW'/'RapidRAW.exe'
SRGB=ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB'))
FILM=sorted((RR.parent/'resources/film_luts').glob('*.cube'))
dll=ctypes.CDLL(str(HOME/'grade.dll'))
dll.grade.argtypes=[ctypes.c_void_p,ctypes.c_size_t,ctypes.c_void_p,ctypes.c_size_t];dll.grade.restype=None
def ident(f):
 f=Path(f);return hashlib.blake2s((str(f.resolve())+str(f.stat().st_mtime_ns)+str(f.stat().st_size)).encode(),digest_size=10).hexdigest()
def small(a,n):
 h,w=a.shape[:2];k=n/max(h,w)
 if k>=1 or n<=0:return a
 return cv2.resize(a,(max(1,round(w*k)),max(1,round(h*k))),interpolation=cv2.INTER_AREA)
def jpg(a,f,q=91):
 a=(a>>8).astype('uint8') if a.dtype==np.uint16 else a
 ok,b=cv2.imencode('.jpg',a[:,:,::-1],[1,q])
 if not ok:raise ValueError('预览编码失败')
 temp=f.with_suffix('.'+str(os.getpid())+'-'+str(threading.get_ident())+'.tmp');b.tofile(temp);os.replace(temp,f)
def rawfile(f):
 out=CACHE/(ident(f)+'-raw.tif')
 if not out.exists():
  tmp=CACHE/(ident(f)+'-'+str(os.getpid())+'-'+str(threading.get_ident())+'.tif')
  p=subprocess.run([str(RR),'export',str(f),'--output',str(tmp),'--format','tiff','--tiff-bit-depth','16','--keep-metadata'],creationflags=0x08000000,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=180)
  if not p.returncode and tmp.exists():os.replace(tmp,out)
 return out
def thumb(f):
 if f.suffix.lower()[1:] in RAW:
  import rawpy
  with rawpy.imread(str(f)) as r:
   t=r.extract_thumb(); im=Image.open(BytesIO(t.data)) if t.format==rawpy.ThumbFormat.JPEG else Image.fromarray(t.data)
 else:im=Image.open(f)
 with im:
  im.draft('RGB',(200,200));im.thumbnail((240,240));return np.asarray(ImageOps.exif_transpose(im).convert('RGB'))
P3=(HOME/'DisplayP3.icc').read_bytes()
def linear_profile():
 import struct
 b=bytearray(P3);b[84:100]=bytes(16)
 for i in range(int.from_bytes(b[128:132],'big')):
  n=132+12*i;off=int.from_bytes(b[n+4:n+8],'big')
  if b[n:n+4] in (b'rTRC',b'gTRC',b'bTRC'):
   b[off:off+16]=struct.pack('>4sIII',b'para',0,0,65536);b[n+8:n+12]=struct.pack('>I',16)
  elif b[n:n+4]==b'desc':
   name='Linear P3'.encode('utf-16-be');length=int.from_bytes(b[n+8:n+12],'big')
   if length>=28+len(name):b[off+20:off+24]=struct.pack('>I',len(name));b[off+28:off+28+len(name)]=name
 return bytes(b)
LINEAR=linear_profile()
def convert(a,source,target=P3):
 import imagecodecs
 if not source:source=SRGB.tobytes()
 if source==target:return a
 return imagecodecs.cms_transform(np.ascontiguousarray(a),source,target,colorspace='rgb',outcolorspace='rgb',outdtype='uint16')
def vipsread(f):
 import pyvips as v
 v.cache_set_max(0)
 a=v.Image.new_from_file(str(f)).autorot()
 if a.hasalpha():raise ValueError('此图含透明通道，请使用原件复制或专业显影')
 icc=a.get('icc-profile-data') if a.get_typeof('icc-profile-data') else None
 if a.bands==1:a=a.bandjoin([a,a]);icc=None
 if a.bands!=3 or a.format not in ('uchar','ushort'):raise ValueError('仅支持 RGB 8/16 位，浮点 HDR 请用专业显影')
 arr=a.numpy()
 return convert(arr.astype('uint16')*257 if arr.dtype==np.uint8 else arr,icc)
def unpack(f,image,depth=0,prim=12):
 import pq
 a,g=pq.split(image,depth,prim)
 if np.max(g)>.0001:
  temp=CACHE/(ident(f)+'-'+str(os.getpid())+'-'+str(threading.get_ident())+'.npy')
  np.save(temp,g);os.replace(temp,CACHE/(ident(f)+'-pq.npy'))
 return a
def decode(f):
 ext=f.suffix.lower()[1:]
 if ext in RAW:
  try:
   p=rawfile(f)
   if p.exists():return vipsread(p)
  except Exception:pass
  import rawpy
  with rawpy.imread(str(f)) as r:return convert(r.postprocess(output_bps=16,use_camera_wb=True,output_color=rawpy.ColorSpace.sRGB),None)
 if ext in ['tif','tiff']:
  with tifffile.TiffFile(f) as t:
   page=t.pages[0]
   if page.dtype==np.float32 and (page.description or '').startswith('Linear Display P3') and len(page.shape)==3 and page.shape[-1]==3:
    return unpack(f,page.asarray())
 if ext in ['tif','tiff','png','jxl']:return vipsread(f)
 if ext in ('heif','heic','avif'):
  owner=pillow_heif.open_heif(f,convert_hdr_to_8bit=False,hdr_to_16bit=True)
  a=np.asarray(owner).copy()
  if a.ndim!=3 or a.shape[-1]!=3:raise ValueError('仅支持无透明通道的 RGB')
  prof=owner.info.get('icc_profile')
  depth=int(owner.info.get('bit_depth',8))
  if not prof:
   nclx=owner.info.get('nclx_profile') or {}
   if nclx.get('transfer_characteristics')==16 and nclx.get('color_primaries') in (12,9) and depth>=10:
    return unpack(f,a,depth,nclx['color_primaries'])
   if nclx.get('transfer_characteristics') in (16,18):raise ValueError('PQ / HLG 需要专用解码，请使用专业显影')
   if nclx.get('color_primaries')==12:prof=P3
  if depth in (10,12) and a.dtype==np.uint16:
   a=cv2.multiply(a,65535/((2**depth-1)<<(16-depth)),dtype=cv2.CV_16U)
  return convert(a.astype('uint16')*257 if a.dtype==np.uint8 else a,prof)
 with Image.open(f) as im:
  if 'A' in im.getbands():raise ValueError('透明通道请使用原件复制')
  prof=im.info.get('icc_profile')
  rgb=ImageOps.exif_transpose(im).convert('RGB')
  return convert(np.array(rgb,dtype=np.uint16)*257,prof)
def geometry(a,d):
 if d.get('rotation'):a=np.rot90(a,-int(d['rotation']))
 if d.get('flip'):a=a[:,::-1]
 h,w=a.shape[:2]
 ratio=float(d.get('ratio',0));z=1-d.get('crop',0)*.01
 W=max(1,round(min(w,h*ratio if ratio else w)*z));H=max(1,round(min(h,w/ratio if ratio else h)*z))
 x=round((w-W)*(d.get('cx',0)+100)/200);y=round((h-H)*(d.get('cy',0)+100)/200)
 return np.ascontiguousarray(a[y:y+H,x:x+W])
def apply(a,lut):
 a=np.ascontiguousarray(a)
 dll.grade(a.ctypes.data,a.size//3,lut.ctypes.data,lut.shape[0]);return a
@functools.lru_cache(8)
def film(i):
 arr=np.loadtxt(FILM[i-1],skiprows=34,dtype='float32')
 n=round(len(arr)**(1/3))
 return np.ascontiguousarray(arr.reshape(n,n,n,3).transpose(2,1,0,3))
def cube(n):
 x=np.linspace(0,1,n,dtype='float32')
 return np.stack(np.meshgrid(x,x,x,indexing='ij'),axis=-1).reshape(-1,3)
def mixer(a,d):
 if not any(d.get('hsl'+str(i)+j) for i in range(8) for j in 'hsl'):return a
 hls=cv2.cvtColor(a.clip(0,1).reshape(-1,1,3),cv2.COLOR_RGB2HLS).reshape(-1,3)
 H,L,S=hls.T
 centers=np.array([0.,32.,60.,120.,180.,225.,275.,325.,360.])
 # Circular tent weights give continuous transitions across the red boundary.
 weights=[]
 for name in 'hsl':
  controls=[d.get('hsl'+str(i%8)+name,0) for i in range(9)]
  weights.append(np.interp(H,centers,controls).astype('float32')*.01)
 fade=(S*7).clip(0,1)
 H[:]=(H+weights[0]*32*fade)%360.
 L[:]=(L+weights[2]*fade*L*(1-L)).clip(0,1)
 S[:]=(S*(1+weights[1])).clip(0,1)
 return cv2.cvtColor(hls.reshape(-1,1,3),cv2.COLOR_HLS2RGB).reshape(-1,3)
def rgb_xyz(points):
 # xy primaries, D65 white
 p=np.array(points).T
 m=np.vstack((p,1-p.sum(0)))
 return m*np.linalg.solve(m,[.3127/.329,1,.3583/.329])
p3_xyz=rgb_xyz([[.68,.32],[.265,.69],[.15,.06]])
v_xyz=rgb_xyz([[.73,.28],[.165,.84],[.1,-.03]])
to_v=np.linalg.solve(v_xyz,p3_xyz).T.astype('float32')
def make(d,n):
 a=cube(n)
 def v(k):return d.get(k,0)*.01
 wb=np.array([v('warm')*.22+v('tint')*.06,-v('tint')*.15,-v('warm')*.22+v('tint')*.04],np.float32)
 a*=np.exp2(wb+d.get('ev',0)/2.2)
 if d.get('film') and d.get('amount',0):
  lin=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
  lin=(lin@to_v).clip(0,None)*np.exp2(np.float32(d.get('negativeEV',0)))
  vlog=np.where(lin<=.01,5.6*lin+.125,.241514*np.log10(lin+.00873)+.598206)
  index=int(d['film'])
  if index<1 or index>len(FILM):raise ValueError('缺少胶片 LUT')
  srgb=apply((vlog.clip(0,1)*65535+.5).astype('uint16'),film(index))
  b=convert(srgb.reshape(-1,1,3),SRGB.tobytes(),P3).reshape(-1,3).astype('float32')/65535
  # Additional digital print controls after the combined negative/paper LUT.
  b=.42+(b-.42)*(1+v('paperContrast')*.45)
  b*=np.exp2(np.float32(-d.get('paperEV',0)/2.2))
  b+=np.array([v('paperWarm')*.045,0,-v('paperWarm')*.045],np.float32)
  a+=(b.clip(0,1)-a)*v('amount')
 y=(a[:,0]*.2289746+a[:,1]*.6917385+a[:,2]*.0792869).clip(0,1)
 grad=(v('shadow')*(1-y)**3+v('high')*y**3)*y*(1-y)*2.7
 grad+=v('mid')*(4*y*(1-y))**3*.27
 grad+=v('white')*y**4*.22+v('black')*(1-y)**4*.16
 grad+=(v('contrast')*.9+v('haze')*.45)*(y-.46)*(1-(y-.5)**2*3.2)-v('haze')*.045
 a+=grad[:,None]
 chroma=np.max(a,axis=1)-np.min(a,axis=1)
 sat=1+v('sat')+v('vib')*(1-chroma.clip(0,1))*.9
 if any(d.get(k) for k in ['green','blue','orange']):
  r,g,b=a.T
  sat+=v('green')*np.clip((g-(r+b)*.5)*8,0,1)+v('blue')*np.clip((b-r)*5,0,1)+v('orange')*np.clip((r-b)*5,0,1)
 a+=(a-a.mean(axis=1,keepdims=True))*(sat-1)[:,None]
 a=mixer(a,d)
 if d.get('match') and d.get('stats'):
  src,ref=np.array(d['stats'],np.float32)
  a+=(((a-src[0])*(ref[1]/(src[1]+.001)).clip(.55,1.8)+ref[0])-a)*v('match')
 if d.get('fade'):a+=(.11-a*.10)*v('fade')
 return np.ascontiguousarray(a.clip(0,1).reshape(n,n,n,3),dtype='float32')
def tone_curve(a,d):
 curves=d.get('curves',{})
 if not curves:return a
 xx=np.arange(65536,dtype=np.float64)/65535.
 def evaluate(x,points):
  if not points:return x
  X,Y=np.asarray(points,float).T
  if len(X)<3:return np.interp(x,X,Y)
  # Shape preserving cubic Hermite interpolation. Same slopes as the editor.
  slope=np.diff(Y)/np.diff(X)
  tangents=[slope[0]]+[2*l*r/(l+r) if l*r>0 else 0 for l,r in zip(slope[:-1],slope[1:])]+[slope[-1]]
  i=np.clip(np.searchsorted(X,x,'right')-1,0,len(X)-2)
  step=X[i+1]-X[i];t=(x-X[i])/step
  m=np.asarray(tangents)
  return Y[i]+(Y[i+1]-Y[i])*t*t*(3-2*t)+step*t*(1-t)*((1-t)*m[i]-t*m[i+1])
 y=evaluate(xx,curves.get('rgb'))
 for i,k in enumerate(('r','g','b')):
  lut=(evaluate(y,curves.get(k)).clip(0,1)*65535+.5).astype('uint16')
  a[:,:,i]=lut[a[:,:,i]]
 return a
def process(a,d,fast=False,patch=None):
 a=a.copy(order='C')
 if any(k.startswith('hsl') and v for k,v in d.items()) or any(d.get(k) for k in 'ev warm tint sat contrast vib high shadow mid white black haze fade green orange blue match film'.split()):
  a=apply(a,make(d,25 if fast else 49))
 a=tone_curve(a,d)
 h,w=a.shape[:2]
 for key,sigma in [('noise',.95),('clarity',4.2),('sharp',.96)]:
  if d.get(key):
   strength=d[key]*dict(noise=-.009,clarity=.009,sharp=.014)[key]
   a=cv2.addWeighted(a,1+strength,cv2.GaussianBlur(a,(0,0),sigma),-strength,0)
 if d.get('vignette') or d.get('grain'):
  rng=np.random.default_rng(27)
  xx=np.linspace(-1,1,w,dtype=np.float32)**2; yy=np.linspace(-1,1,h,dtype=np.float32)**2
  if patch:
   W,H,X,Y,N=patch
   xx=np.linspace(-1,1,W,dtype=np.float32)[X:X+N]**2
   yy=np.linspace(-1,1,H,dtype=np.float32)[Y:Y+N]**2
  for y in range(0,h,128):
   b=a[y:y+128].astype('float32')
   b*=1-(xx+yy[y:y+128,None])[:,:,None]**1.6*(d.get('vignette',0)*.002)
   if d.get('grain'):b+=rng.standard_normal((*b.shape[:2],1),dtype='float32')*(d['grain']*19)
   a[y:y+128]=b.clip(0,65535)
 return a
def stats(a):
 b=small(a,240).reshape(-1,3).astype('float32')/65535
 return [b.mean(0).tolist(),b.std(0).tolist()]
def metadata(f):
 try:
  with Image.open(f) as im:
   e=im.getexif();ex=e.get_ifd(34665)
   return '   ·   '.join(str(i) for i in [e.get(272,''),('ISO '+str(ex[34855])) if 34855 in ex else '',('ƒ/'+str(round(float(ex[33437]),1))) if 33437 in ex else ''] if i)
 except Exception:return ''
def camera_data(f,wide=False):
 # Copy only exposure, lens and capture time. Exclude GPS, device identifiers,
 # Apple maker notes, thumbnails, dimensions and source orientation.
 with Image.open(f) as src:
  e=src.getexif()
  if not e:return b''
  b=Image.Exif()
  for tag in (271,272,306):
   if tag in e:b[tag]=e[tag]
  sub=e.get_ifd(34665)
  keys=(33434,33437,34855,36867,36868,36880,36881,36882,37377,37378,37379,37380,37383,37385,37386,41989,42035,42036)
  data={tag:sub[tag] for tag in keys if tag in sub}
  if not b and not data:return b''
  b[274]=1;b[305]='Luma Studio';b[34665]={**data,40961:65535 if wide else 1}
  return b.tobytes()
def write(a,p,fmt,quality,exif=b'',date=None):
 if fmt not in ('jpg','p3jpg','spng','spng16','stif','tif','png'):raise ValueError('未知输出格式')
 profile=P3
 if fmt in ('jpg','spng','spng16','stif'):
  profile=SRGB.tobytes()
  a=convert(a,P3,profile)
 if fmt in ('stif','tif'):
  tifffile.imwrite(p,a,photometric='rgb',datetime=date,iccprofile=profile,metadata=None,compression='deflate',compressionargs={'level':2},maxworkers=4)
 elif fmt in ('spng16','png'):
  import pyvips as v
  im=v.Image.new_from_memory(a.tobytes(),a.shape[1],a.shape[0],3,'ushort').copy(interpretation='rgb16')
  if date:
   for tag in ['ifd0-DateTime','ifd2-DateTimeOriginal','ifd2-DateTimeDigitized']:
    im.set_type(v.GValue.gstr_type,'exif-'+tag,date.strftime('%Y:%m:%d %H:%M:%S'))
  im.set_type(v.GValue.blob_type,'icc-profile-data',profile);im.pngsave(str(p),bitdepth=16,compression=3)
 else:
  im=Image.fromarray(cv2.convertScaleAbs(a,alpha=1/257))
  if fmt=='spng':im.save(p,format='PNG',compress_level=3,icc_profile=profile,exif=exif)
  else:im.save(p,format='JPEG',quality=quality,subsampling=0,exif=exif,icc_profile=profile)
