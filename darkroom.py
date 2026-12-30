"""Local subject selection, multiband retouch and deterministic print emulsion."""
import sys, threading, functools, math, json, os
from pathlib import Path
import cv2
import numpy as np
VISION=Path(__file__).resolve().parent/'local_vision'
_guard=threading.Lock()

@functools.lru_cache(1)
def network():
 if str(VISION) not in sys.path:sys.path.insert(0,str(VISION))
 import onnxruntime as rt
 options=rt.SessionOptions()
 options.intra_op_num_threads=min(8,max(2,(os.cpu_count() or 8)//2))
 options.inter_op_num_threads=1
 return rt.InferenceSession(str(VISION/'model.onnx'),sess_options=options,providers=['CPUExecutionProvider'])

def contour(rgb,alpha):
 # Colour-guided upsampling. Use the edge detail in the actual frame.
 h,w=rgb.shape[:2]
 g=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(np.float32)/255
 p=cv2.resize(alpha,(w,h),interpolation=cv2.INTER_LINEAR)
 def avg(x):return cv2.boxFilter(x,-1,(11,11))
 mean=avg(g);base=avg(p)
 a=(avg(p*g)-base*mean)/(avg(g*g)-mean*mean+.0016)
 return np.clip(avg(a)*g+avg(base-a*mean),0,1)

def subjects(rgb):
 im=cv2.resize(rgb,(512,512)).astype(np.float32)/255
 im=(im-np.float32([.485,.456,.406]))/np.float32([.229,.224,.225])
 logits=network().run(None,{'pixel_values':np.ascontiguousarray(im.transpose(2,0,1)[None])})[0][0]
 logits-=np.max(logits,axis=0)
 np.exp(logits,out=logits);total=logits.sum(axis=0)
 return {k:contour(rgb,np.clip((logits[c]/total-.12)*1.57,0,1)) for k,c in [('autoSky',2),('person',12)]}

def faces(rgb):
 h,w=rgb.shape[:2]
 scale=max(1.,520/max(h,w))
 frame=cv2.resize(rgb,None,fx=scale,fy=scale) if scale!=1 else rgb
 H,W=frame.shape[:2]
 det=cv2.FaceDetectorYN.create(str(VISION/'yunet.onnx'),'',(W,H),.68,.3,100)
 found=det.detect(cv2.cvtColor(frame,cv2.COLOR_RGB2BGR))[1]
 matte=np.zeros((H,W),np.float32)
 if found is None:return cv2.resize(matte,(w,h))
 # Fit a per-face skin model to nose and cheek samples. Landmarks orient
 # the prior. Protect eyelids, lips and high-contrast boundaries.
 lab=cv2.cvtColor(frame,cv2.COLOR_RGB2LAB).astype('float32')
 for row in found:
  x,y,bw,bh=row[:4];eyes=row[4:8].reshape(2,2);nose=row[8:10];lips=row[10:14].reshape(2,2)
  l=max(0,int(x-bw*.09));r=min(W,int(x+1.09*bw))
  t=max(0,int(y-bh*.08));b=min(H,int(y+bh*1.04))
  if r-l<6 or b-t<6:continue
  block=lab[t:b,l:r];Y,X=np.mgrid[t:b,l:r].astype('float32')
  def distance(pt):return ((X-pt[0])/bw)**2+((Y-pt[1])/bh)**2
  seeds=np.minimum.reduce([distance(nose),*[distance(nose*.48+eye*.52+[0,bh*.13]) for eye in eyes]])<.0045
  if not np.any(seeds):continue
  swatch=np.median(block[seeds],axis=0)
  diff=(block-swatch)/np.float32([87,15,16])
  z=np.exp(-.6*(diff*diff).sum(axis=2))
  z*=np.clip((.27-distance([x+bw*.5,y+bh*.52]))*11,0,1)
  for point in [*eyes,*lips,lips.mean(axis=0)]:z*=np.clip(distance(point)*85,0,1)
  matte[t:b,l:r]=np.maximum(matte[t:b,l:r],z)
 return cv2.resize(matte,(w,h))

source_sizes={}
source_reader=None

def detection_frame(f,key):
 from photo import decode,small,convert,P3,SRGB
 if source_reader is not None:frame=source_reader(f,key)
 else:
  a=decode(f);source_sizes[key]=a.shape[1],a.shape[0];frame=small(a,1440)
 return cv2.convertScaleAbs(convert(frame,P3,SRGB.tobytes()),alpha=1/257)

@functools.lru_cache(12)
def semantic(f,key,mode):
 from photo import CACHE
 def dest(k):return CACHE/(key+'-aligned4-'+k+'.png')
 with _guard:
  path=dest(mode)
  if path.is_file() and key in source_sizes:
   arr=cv2.imdecode(np.fromfile(path,dtype='uint8'),0)
   if arr is not None:return arr
  rgb=detection_frame(f,key)
  maps={'face':faces(rgb)} if mode=='face' else subjects(rgb)
  result=None
  for k,p in maps.items():
   a=np.uint8(np.clip(p*255+.5,0,255))
   tmp=dest(k).with_suffix('.part')
   try:
    cv2.imencode('.png',a)[1].tofile(tmp);os.replace(tmp,dest(k))
   except OSError:pass
   if k==mode:result=a
  return result

def soft_blur(a,sigma):
 h,w=a.shape[:2]
 step=max(1,int(sigma/2.5))
 if step==1:return cv2.GaussianBlur(a,(0,0),max(.35,sigma))
 b=cv2.resize(a,(max(1,w//step),max(1,h//step)),interpolation=cv2.INTER_AREA)
 return cv2.resize(cv2.GaussianBlur(b,(0,0),sigma/step),(w,h))

_retouch=threading.local()
def retouch(a,z,m,patch):
 low=m.get('skinLow',0)*.01;high=m.get('skinHigh',0)*.01
 if not low and not high:return
 h,w=z.shape;span=min(patch[:2]) if patch else min(w,h)
 sigma=min(60,max(1.3,span*.0038))
 # Cache only immutable copies of the input. Check changes from upstream
 # edits even if the mask itself is the same object.
 entry=getattr(_retouch,'last',None)
 if entry and entry[0] is z and entry[1]==sigma and np.array_equal(a[entry[7]],entry[3]):
  _,_,region,_,dst,lo,hi,_=entry
  a[region]=cv2.addWeighted(cv2.scaleAdd(lo,low,dst),1,hi,high,0,dtype=cv2.CV_16U)
  return
 x,y,bw,bh=cv2.boundingRect(np.uint8(z>.002))
 if bw==0:return
 step=max(1,int(sigma/2.5))*max(1,int(sigma*2.7/2.5))
 pad=math.ceil(12*sigma+8)
 x1,x2=max(0,x-pad),min(w,x+bw+pad)
 rows=max(224,1500000//(x2-x1))
 prior=None
 for j in range(y,y+bh,rows):
  end=min(j+rows,y+bh)
  top=max(0,((j-pad)//step)*step);bottom=min(h,end+pad)
  region=np.s_[top:bottom,x1:x2]
  p=a[region].astype('float32')
  if prior is not None:p[:j-top]=prior[-(j-top):]
  if end<y+bh:prior=p[max(0,end-top-pad-step):end-top].copy()
  base=soft_blur(p,sigma)
  sl=np.s_[j-top:end-top,x-x1:x+bw-x1]
  smooth=soft_blur(base,sigma*2.7)[sl]
  diff=smooth-base[sl]
  weight=np.exp(cv2.transform(diff*diff,np.full((1,3),-1/192000000,np.float32)))
  alpha=z[j:end,x:x+bw,None]
  lo=diff*(weight[:,:,None]*alpha)
  hi=(p[sl]-base[sl])*alpha
  dst=np.ascontiguousarray(p[sl])
  target=np.s_[j:end,x:x+bw]
  if j==y and end==y+bh and p.size<=3600000 and w*h<=5000000:
   _retouch.last=z,sigma,target,a[region].copy(),dst,lo,hi,region
  a[target]=cv2.addWeighted(cv2.scaleAdd(lo,low,dst),1,hi,high,0,dtype=cv2.CV_16U)

@functools.lru_cache(8)
def raw_paint(width,height,strokes):
 # Composite only a brush's bounding rectangle, preserving stroke order and density.
 out=np.zeros((height,width),np.float32);coverage=np.zeros_like(out)
 for s in json.loads(strokes):
  if not s.get('pts'):continue
  pts=np.int32(np.array(s['pts'])*[width,height]+.5)
  r=max(1,round(min(width,height)*s['r']*.01))
  sigma=max(.4,r*s.get('soft',45)*.006)
  pad=math.ceil(r+3*sigma+2)
  x,y=np.maximum(pts.min(axis=0)-pad,0)
  right,bottom=np.minimum(pts.max(axis=0)+pad+1,[width,height])
  if x>=right or y>=bottom:continue
  brush=np.zeros((bottom-y,right-x),np.uint8)
  pts=pts-[x,y];pts=pts.astype('int32')
  if len(pts)>1:cv2.polylines(brush,[pts],False,255,r*2)
  else:cv2.circle(brush,pts[0],r,255,-1)
  a=soft_blur(brush,sigma).astype('float32')*(s.get('flow',1)/255)
  region=np.s_[y:bottom,x:right]
  out[region]+=a*(s['v']-out[region])
  coverage[region]+=a*(1-coverage[region])
 return out,coverage

@functools.lru_cache(10)
def paint_plane(width,height,feather,strokes):
 out,coverage=raw_paint(width,height,strokes)
 if feather:
  sigma=min(width,height)*feather*.00011
  out=soft_blur(out,sigma);coverage=soft_blur(coverage,sigma)
 return out,coverage

def painted(w,h,strokes,soft,patch):
 W,H=patch[:2] if patch else (w,h)
 scale=min(1.,1700/max(W,H))
 u,v=max(1,round(W*scale)),max(1,round(H*scale))
 planes=paint_plane(u,v,soft,json.dumps(strokes,separators=(',',':')))
 if not patch:return planes if (w,h)==(u,v) else tuple(cv2.resize(p,(w,h)) for p in planes)
 _,_,x,y,n=patch
 xx=((np.arange(w,dtype='float32')+.5)*min(n,W)/w+x)*u/W-.5
 yy=((np.arange(h,dtype='float32')+.5)*min(n,H)/h+y)*v/H-.5
 coords=np.meshgrid(xx,yy)
 return tuple(cv2.remap(p,*coords,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE) for p in planes)

@functools.lru_cache(5)
def emulsion(seed):
 rng=np.random.default_rng(seed)
 grain=rng.standard_normal((1024,1024),dtype='float32')
 marks=np.zeros((1024,1024),np.float32)
 for _ in range(19):
  x,y=rng.integers(0,1024,2)
  cv2.line(marks,(int(x),int(y)),(int(x+rng.integers(-6,7)),int(y+rng.integers(18,245))),float(rng.uniform(-.06,.17)),1)
 for x,y in rng.integers(0,1024,(275,2)):cv2.circle(marks,(int(x),int(y)),1,.09,-1)
 return grain,soft_blur(marks,.48),rng.random()

def develop(a,fx,patch):
 h,w=a.shape[:2];W,H,x,y,n=patch or (w,h,0,0,max(w,h))
 grain,marks,phase=emulsion(int(fx.get('seed',15)))
 xx=(x+(np.arange(w,dtype='float32')+.5)*min(W,n)/w)/W
 yy=(y+(np.arange(h,dtype='float32')+.5)*min(H,n)/h)/H
 soft=fx.get('soft');global_wash=fx.get('all')
 if soft:
  # Create optical softness at a fixed fraction of the print, never resize the deliverable.
  blur=soft_blur(a,max(W,H)/435.)
 if fx.get('strokes'):wash=painted(w,h,fx['strokes'],34,patch)[0]
 else:wash=None
 for i in range(0,h,160):
  p=a[i:i+160];b=p.astype('float32')/65535.
  Y=yy[i:i+len(p),None]
  if soft:
   b=b*.18+blur[i:i+len(p)]*(.82/65535)
   b=b*np.float32([.91,.924,.883])+np.float32([.059,.052,.054])
  if global_wash or wash is not None:
   m=1. if global_wash else wash[i:i+len(p),:,None]
   xx0=xx if phase>.5 else 1-xx
   edge=np.exp(-xx0*12)*(.47+.38*np.cos(Y*5+phase*6))
   edge+=.18*np.exp(-(1-xx0)*33)*np.sin(Y*4)**2
   xy=np.meshgrid(xx*1024,Y.ravel()*1024)
   tex=cv2.remap(grain,*xy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)*.019
   tex+=cv2.remap(marks,*xy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
   leak=(1-b)*(edge[:,:,None]*np.float32([.85,.29,.05]))
   if wash is not None:
    local=wash[i:i+len(p),:,None]
    leak+=(1-b)*local*np.float32([.27,.086,.018])
   b+=m*(leak+tex[:,:,None])
  p[:]=np.clip(b*65535+.5,0,65535)

