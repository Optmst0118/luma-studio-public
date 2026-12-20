import os,sys,json,time,subprocess,threading,queue,math,gc
from pathlib import Path
import numpy as np,cv2
from PIL import Image
HOME=Path(__file__).resolve().parent
SCALE_DIR=Path(os.environ.get('LUMA_SCALE_DIR',str(HOME/'ScaleResfusion')))
SCALE_PYTHON=os.environ.get('LUMA_SCALE_PYTHON',str(SCALE_DIR/'.venv'/'Scripts'/'python.exe'))
MODELS_DIR=Path(os.environ.get('LUMA_MODELS_DIR',str(HOME/'models')))
KEYS=['real_denoising','motion_deblurring','single_image_defocus_deblurring','RealESRGAN_x2plus','HAT-L_x4']
class Neural:
 def __init__(self,dir):
  self.proc=self.model=self.key=None;self.dir=dir; self.last=0
  self.lock=threading.Lock()
 def release(self):
  if self.proc:
   self.proc.kill();self.proc.wait();self.proc=None
  self.key=self.model=None
  if 'torch' in sys.modules:
   import torch
   gc.collect();torch.cuda.empty_cache()
 def generate(self,rgb,settings,cb,cancel):
  if not self.proc or self.proc.poll()!=None:
   self.release()
   self.proc=subprocess.Popen([SCALE_PYTHON,'-u','-X','utf8',str(HOME/'gen.py'),str(os.getpid())],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=open(self.dir/'gen.log','w'),cwd=SCALE_DIR,creationflags=0x08000000,text=True,encoding='utf8',errors='replace')
   self.q=queue.Queue()
   def feed(p,q):
    for line in p.stdout:
     try:q.put(json.loads(line))
     except ValueError:pass
    q.put({'error':'生成引擎已停止，检查可用显存'})
   threading.Thread(target=feed,args=(self.proc,self.q),daemon=True).start()
  a,b=self.dir/'in.npy',self.dir/'out.npy'
  np.save(a,rgb,allow_pickle=False)
  req=dict(seed=int(settings.get('seed',42)),scale=settings.get("_scale",4),file=str(a),out=str(b),prompt=settings.get('prompt') or 'natural camera photograph, realistic textures, soft tonal transitions, true to life',steps=int(settings.get('steps',6)),rsr=float(settings.get('rsr',1)))
  self.proc.stdin.write(json.dumps(req)+'\n');self.proc.stdin.flush()
  while True:
   if cancel.is_set():self.release();raise InterruptedError('已取消')
   try:d=self.q.get(timeout=.2)
   except queue.Empty:continue
   if 'error' in d:self.release();raise ValueError(d['error'])
   if d.get('done'):break
   if 'tile' in d:cb(d['tile'],d['total'])
  result=np.load(b,allow_pickle=False)
  a.unlink(missing_ok=True);b.unlink(missing_ok=True)
  return result
 def run(self,rgb,settings,cb,cancel):
  with self.lock:
   try:
    m=settings['model']
    if m==5:return self.generate(rgb,settings,cb,cancel)
    if self.key!=m:
     self.release()
     import torch
     from spandrel import MAIN_REGISTRY,ModelLoader
     if not hasattr(self,'registered'):
      from spandrel_extra_arches import EXTRA_REGISTRY
      MAIN_REGISTRY.add(*EXTRA_REGISTRY);self.registered=True
     self.model=ModelLoader().load_from_file(MODELS_DIR/(KEYS[m]+'.safetensors')).cuda().eval()
     self.half=m==3 and self.model.supports_half
     if self.half:self.model.half()
     self.key=m
    import torch
    model=self.model
    h,w=rgb.shape[:2];s=model.scale
    size=[320,320,320,448,128][m]
    outscale=1 if settings.get('_reduce') else s
    if h*w*outscale*outscale>170000000:raise ValueError('超出本机显存与内存预算，请选原尺寸增强或先裁切')
    res=np.empty((h*outscale,w*outscale,3),np.uint16)
    tiles=[(x,y) for y in range(0,h,size) for x in range(0,w,size)]
    with torch.inference_mode():
     for i,(x,y) in enumerate(tiles):
      if cancel.is_set():raise InterruptedError('已取消')
      X,Y=max(0,x-32),max(0,y-32);u,v=min(w,x+size),min(h,y+size)
      a=rgb[Y:v+32,X:u+32].astype('float32')/65535
      t=torch.from_numpy(a).permute(2,0,1)[None].cuda()
      b=model(t.half() if self.half else t)[0].permute(1,2,0).float().cpu().numpy()
      if not np.isfinite(b).all():raise ValueError('推理数值异常')
      block=(b[(y-Y)*s:(v-Y)*s,(x-X)*s:(u-X)*s].clip(0,1)*65535+.5).astype('uint16')
      if s!=outscale:block=cv2.resize(block,(u-x,v-y),interpolation=cv2.INTER_AREA)
      res[y*outscale:v*outscale,x*outscale:u*outscale]=block
      cb(i+1,len(tiles))
    return res
   finally:self.last=time.monotonic()
