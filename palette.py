"""Scene-based photographic styles. Work in the same 16-bit Display P3 space
as photo.process. Only low-frequency analysis planes are resolution limited."""
import threading, functools, math
from collections import OrderedDict
import cv2
import numpy as np
from PIL import Image
import photo, darkroom

# warm, magenta, contrast, saturation, shadow hue, highlight hue, black lift
STYLES={
 'neutral':(0,0,0,0,0,0,0),'auto':(0,0,.06,.085,-.009,.008,0),
 'rose':(.021,.029,.035,.038,-.012,.025,.009),
 'amber':(.069,.014,.078,.073,-.025,.051,.011),
 'gold':(.055,-.004,.044,.12,-.009,.038,.004),
 'cool':(-.049,.011,.105,.032,-.036,.016,.005),
 'lush':(.008,-.009,.17,.23,-.032,.023,.002),
 'pearl':(-.012,.016,-.055,-.13,-.028,.017,.041),
 'cinema':(.027,.01,.23,-.072,-.075,.045,.02),
 'mono':(0,0,.24,-1,0,0,.012)}
styles_lock=threading.RLock()
sources=OrderedDict()
def prime(key,rgb):
 with styles_lock:
  if key not in sources:sources[key]=photo.small(rgb,640).copy()
  sources.move_to_end(key)
  while len(sources)>8:sources.popitem(last=False)

def original(f,k):
 with styles_lock:
  if k in sources:return sources[k]
 src=photo.preview_region(f,{},640)
 if src is None:src=photo.small(photo.decode(f),640)
 prime(k,src)
 return src

def exif_noise(f):
 try:
  with Image.open(f) as im:
   e=im.getexif().get_ifd(34665)
   iso=float(e.get(34855,100));seconds=float(e.get(33434,0))
   return min(1.,max(0.,math.log2(max(1,iso/120))/6+min(.24,seconds*.15)))
 except Exception:return 0.

def inspect_source(rgb,aux,noise):
 a=rgb.astype('float32')/65535.
 y=cv2.transform(a,np.float32([[.229,.692,.079]]))
 lo,shadow,mid,high,top=np.percentile(y,[1,12,50,91,99.5])
 chroma=a.max(2)-a.min(2)
 neutral=(chroma<.058)&(y>.17)&(y<.91)
 cast=np.zeros(3)
 if np.count_nonzero(neutral)>max(80,y.size*.012):
  cast=np.median(a[neutral]-y[neutral,None],axis=0)
 # Robust estimate of existing high-frequency noise on low-gradient areas.
 low=cv2.GaussianBlur(y,(5,5),.95)
 grain=np.median(np.abs(y-low))
 clip=np.mean(y>.983)
 contrast=top-lo
 boost=np.clip(.485-mid,-.19,.255)
 lift=np.clip(.165-shadow,-.08,.14)
 detail=min(1.,float(grain*63+noise*.4))
 peak=min(4.,math.log2(max(1.,float(aux.get('headroom',1)))))
 vals=(mid,contrast,boost,lift,high,clip,np.mean(chroma),cast[0]-cast[2],cast[1],detail,peak)
 # Actual representative swatches selected by frequency, not a hard-coded rainbow.
 flat=a.reshape(-1,3)
 ix=((flat*9).astype('int32')@np.int32([100,10,1]))
 order=np.argsort(np.bincount(ix))[::-1]
 sw=[]
 for code in order[:100]:
  mask=ix==code
  if not np.any(mask):break
  p=flat[mask].mean(0)
  if all(np.linalg.norm(p-v)>.135 for v in sw):sw.append(p)
  if len(sw)==5:break
 colors=['#%02x%02x%02x'%tuple(np.uint8(x*255)) for x in sorted(sw,key=np.mean)]
 return tuple(round(float(x),5) for x in vals),colors

@functools.lru_cache(40)
def analyze(f,k):
 import hdr
 return inspect_source(original(f,k),hdr.maps(f,k),exif_noise(f))

@functools.lru_cache(12)
def masks(f,k):
 import hdr
 aux=hdr.maps(f,k)
 rgb=original(f,k);h,w=rgb.shape[:2]
 def plane(mode):
  try:return cv2.resize(darkroom.semantic(f,k,mode),(w,h)).astype('float32')/255
  except (RuntimeError,ImportError,cv2.error,OSError,ValueError):return np.zeros((h,w),np.float32)
 face=plane('face');person=plane('person')
 sky=cv2.resize(aux['semanticskymatte'],(w,h)).astype('float32')/255 if 'semanticskymatte' in aux else plane('autoSky')
 gain=np.zeros_like(face)
 if 'hdrgainmap' in aux:
  g=cv2.resize(aux['hdrgainmap'],(w,h)).astype('float32')
  gain=g/max(.001,math.log2(float(aux.get('headroom',1)))) if aux.get('pq') else g/255
 # Include skin-covered parts of the subject below the chin. Restrict hue
 # based protection to detected people to avoid treating warm walls as faces.
 r,g,b=cv2.split(rgb.astype('float32')/65535.)
 skin=np.clip((r-b-.006)*7,0,1)*np.clip((g-b+.035)*12,0,1)*np.clip((r-g+.04)*15,0,1)
 covered=np.maximum(face,person*skin*.68)
 light=cv2.transform(rgb.astype('float32'),np.float32([[.229,.692,.079]]))/65535
 surround=cv2.GaussianBlur(light,(0,0),max(1.,min(w,h)*.022))
 background=np.clip(.56*sky+.85*gain,0,1)*(1-person)
 # Pack four guide planes. Map/crop them in the same coordinate system as
 # normal masks, including 100% inspection tiles.
 return np.uint8(np.clip(np.stack((covered,background,surround,face),axis=2)*255+.5,0,255))

def options(d):
 v=d.get('palette')
 if v is not None:return v,1.
 look=d.get('rollLook') or {}
 return look.get('params',{}).get('palette'),look.get('mix',100)*.01

def params(v,mix):
 name=v.get('style','neutral')
 tone=np.clip(v.get('tone',0),-100,100)/100
 color=np.clip(v.get('color',0),-100,100)/100
 strength=np.clip(v.get('strength',80)*mix,0,100)/100
 return name,float(tone),float(color),float(strength)

@functools.lru_cache(32)
def table(basis,name,tone,color,power,n):
 mid,span,ev,sh,hi,clip,chroma,wb,green,noise,peak=basis
 warm,pink,punch,sat,cold,hot,fade=STYLES.get(name,STYLES['neutral'])
 rgb=photo.cube(n)
 y=cv2.transform(rgb.reshape(-1,1,3),np.float32([[.229,.692,.079]])).reshape(-1,1)
 auto=name=='auto'
 if auto:
  warm-=min(.036,max(-.036,wb*.88));pink+=green*.79
  punch+=np.clip((.78-span)*.36,-.085,.15)
  sat+=np.clip((.166-chroma)*.72,-.09,.13)
 pivot=4*y*(1-y)
 # Preserve black and white anchors, moving the most useful middle and
 # shadow ranges by the requested tone. Roll off before clipping.
 t=(tone*.225*(1.25-y)+punch*(y-.45))*pivot+fade*(1-y)**2
 if auto:t+=pivot*(ev*.72+sh*(1-y)**2-.075*y**3*min(1.,clip*30))
 if tone>0:t-=tone*pivot*y**4*(.058+peak*.011)
 target=np.clip(y+t,0,1)
 scale=max(0.,(1+sat)*(1+color*(.92 if color<0 else .78)))
 if name=='mono':scale=0.
 hue=warm+cold*(1-y)**2+hot*y*y
 delta=(rgb-y)*scale
 delta+=pivot*(hue*np.float32([[.79,.035,-.91]])+pink*np.float32([[.45,-.57,.35]]))
 # Limit channel excursions without a flat hard-clipped channel.
 limit=np.minimum((1-target)/np.maximum(.00001,delta.max(1,keepdims=True)),target/np.maximum(.00001,-delta.min(1,keepdims=True)))
 out=target+delta*np.minimum(1,limit)
 return np.ascontiguousarray((rgb+(out-rgb)*power).clip(0,1).reshape(n,n,n,3),'float32')

def tile_guides(guide,d,w,h,patch):
 a=photo.geometry(guide,d)
 if not patch:return cv2.resize(a,(w,h))
 W,H,x,y,n=patch
 xx=((np.arange(w,dtype='float32')+.5)*min(n,W)/w+x)*a.shape[1]/W-.5
 yy=((np.arange(h,dtype='float32')+.5)*min(n,H)/h+y)*a.shape[0]/H-.5
 return cv2.remap(a,*np.meshgrid(xx,yy),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)

def render(a,d,aux,patch=None):
 v,mix=options(d)
 if not v:return
 name,tone,color,power=params(v,mix)
 if not power:return
 f,k=aux['_source']
 basis,_=analyze(f,k)
 h,w=a.shape[:2];fast=max(h,w)<=1080 and not patch
 guide=masks(f,k)
 look=table(basis,name,tone,color,power,25 if fast else 49)
 tex=v.get('texture','film');grain=v.get('grain',False)
 depth=np.clip(v.get('depth',64)/100,0,1)*power
 # More colour and more intensity bring the silver and warm edge veil up.
 rich=depth*(.72+.28*color)
 sigma=(max(patch[:2]) if patch else max(w,h))/138.
 light=darkroom.soft_blur(photo.small(a,820) if not patch else a,max(.75,sigma*min(1,820/max(w,h))) if not patch else max(.75,sigma)) if tex=='glow' and depth else None
 if tex=='skin' and depth:
  skin=tile_guides(guide[:,:,3],d,w,h,patch).astype('float32')/255
  darkroom.retouch(a,skin,dict(skinLow=73*depth,skinHigh=10*depth),patch)
  del skin
 # Resample in horizontal strips to avoid several full-size float buffers.
 flat=photo.geometry(guide,d)
 W,H,x0,y0,n=patch or (w,h,0,0,max(h,w))
 xx=((np.arange(w,dtype='float32')+.5)*min(n,W)/w+x0)/W
 for y in range(0,h,192):
  block=a[y:y+192]
  yy=((np.arange(y,y+len(block),dtype='float32')+.5)*min(n,H)/h+y0)/H
  m=cv2.remap(flat,*np.meshgrid(xx*flat.shape[1]-.5,yy*flat.shape[0]-.5),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
  skin,sky,local,face=cv2.split(m.astype('float32')/255)
  old=block.copy()
  b=photo.apply(block,look)
  weight=1-skin*.46-sky*(.22 if tone>0 or name=='auto' else .083)
  if name=='mono':weight[:]=1.
  delta=cv2.subtract(b,old,dtype=cv2.CV_32F)
  change=delta*weight[:,:,None]
  if name=='auto' or tone:
   amount=tone*.062+(.042 if name=='auto' else 0)
   change+=((.55-local)*local*(1-local)*power*amount*196605)[:,:,None]
  if light is not None:
   gx=(xx-x0/W)*(W/min(W,n))*light.shape[1]-.5
   gy=(yy-y0/H)*(H/min(H,n))*light.shape[0]-.5
   bloom=cv2.remap(light,*np.meshgrid(gx,gy),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
   change+=np.maximum(0,bloom.astype('float32')-27400)*(1-old.astype('float32')/65535)*(.89*depth)
  if tex=='film' or grain:
   seed=int(k[:7],16) if all(i in '0123456789abcdef' for i in k[:7]) and k else 15
   silver,marks,phase=darkroom.emulsion(seed)
   xy=np.meshgrid(xx*1024,yy*1024)
   noise=cv2.remap(silver,*xy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
   noise*=float((820*rich if tex=='film' else 0)+(1150*power if grain else 0))*(1-basis[9]*.37)
   change+=(noise*(1-.46*skin))[:,:,None]
   if tex=='film':
    edge=(np.exp(-13*(xx if phase>.5 else 1-xx))*(.54+.34*np.cos(yy[:,None]*5+phase*6)))
    veil=rich*(.045+.32*edge)*(1-skin*.72)
    scuff=cv2.remap(marks,*xy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
    change+=(65535.-old)*veil[:,:,None]*np.float32([1.,.68,.39])
    change+=(scuff*rich*24500)[:,:,None]
  block[:]=np.clip(old+change+.5,0,65535)


def apply_styles(a,d,aux,patch=None):
 if not aux.get('_source'):return
 roll=d.get('rollLook') or {}
 film=roll.get('params',{}).get('palette')
 if film:render(a,{**d,'palette':None},aux,patch)
 if d.get('palette'):render(a,d,aux,patch)

def proofs(f,k,d):
 import base64,hdr
 basis,colors=analyze(f,k)
 ref=photo.small(photo.geometry(original(f,k),d),146)
 out={}
 for name in STYLES:
  spec=dict(style=name,texture='standard',strength=80)
  a=photo.apply(ref.copy(),table(basis,*params(spec,1.),25))
  rgb=photo.convert(a,photo.P3,photo.SRGB.tobytes())
  jpg=cv2.imencode('.jpg',(rgb[:,:,::-1]>>8).astype('uint8'),[1,87])[1]
  out[name]='data:image/jpeg;base64,'+base64.b64encode(jpg).decode('ascii')
 return dict(chips=colors,proofs=out)

def quick(a,settings,k):
 # Low-cost strip previews never force a whole RAW decode or model load.
 v,mix=options(settings)
 if not v:return a
 basis=inspect_source(a,{},0.)[0]
 return photo.apply(a,table(basis,*params(v,mix),25))

