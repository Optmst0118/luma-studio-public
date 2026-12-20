import os,sys,json,threading,time
from pathlib import Path
parent=int(sys.argv[1])
def watch():
 import ctypes
 k=ctypes.windll.kernel32
 k.OpenProcess.restype=ctypes.c_void_p
 h=k.OpenProcess(0x100000,False,parent)
 if h and k.WaitForSingleObject(ctypes.c_void_p(h),0xffffffff)==0:os._exit(0)
threading.Thread(target=watch,daemon=True).start()
def say(**d):print(json.dumps(d),flush=True)
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',TOKENIZERS_PARALLELISM='false')
sys.path.insert(0,os.environ.get('LUMA_SCALE_DIR',str(Path(__file__).resolve().parent/'ScaleResfusion')))
from luma_gen import GenEngine,torch,AutocastKwargs,prepare_image_latents,prepare_latents_from_image_latents,decode_vae_image
from PIL import Image
from PIL.ImageOps import expand
import numpy as np
import luma_gen as source
import hashlib
class LocalEngine(GenEngine):
 def __init__(self):
  # Keep diffusion weights warm. A saved prompt needs no text encoder at all.
  start=time.time()
  self.variant='4B'
  self.dtype=source.torch.float16
  self.device=source.torch.device("cuda")
  self.accelerator=source.Accelerator(mixed_precision="fp16")
  path=os.path.join(source.LORA_DIR,source.VARIANTS[self.variant])
  from resfusion_flux2 import Flux2Transformer2DModel
  self.transformer=Flux2Transformer2DModel.from_pretrained(source.MODEL_DIR,subfolder="transformer",torch_dtype=self.dtype,low_cpu_mem_usage=True)
  self.transformer.requires_grad_(False)
  self.transformer.load_lora_adapter(path,weight_name=os.path.basename(path),adapter_name="default_transformer")
  self.transformer.to(self.device,dtype=self.dtype).eval()
  self.vae=source.AutoencoderKLFlux2.from_pretrained(source.MODEL_DIR,subfolder="vae").to(self.device,dtype=self.dtype).eval()
  self.pipe=None;self.prompt_cache={}
  self.load_seconds=round(time.time()-start,1)
 def encode_prompt(self,prompt):
  if prompt in self.prompt_cache:return self.prompt_cache[prompt]
  if len(self.prompt_cache)>3:self.prompt_cache.clear()
  mt=[x.stat().st_mtime_ns for x in sorted((Path(source.MODEL_DIR)/'text_encoder').glob('*.safetensors'))]
  key=hashlib.sha256((repr(mt)+prompt).encode()).hexdigest()
  path=Path(__file__).parent/'cache'/('prompt-'+key+'.npz')
  if path.exists():
   with np.load(path,allow_pickle=False) as data:
    pair=tuple(source.torch.from_numpy(data[name]).to(self.device) for name in ('pe','ti'))
   self.prompt_cache[prompt]=pair
   return pair
  if self.pipe is None:
   self.pipe=source.Flux2KleinPipeline.from_pretrained(source.MODEL_DIR,transformer=None,vae=None,scheduler=None,torch_dtype=self.dtype)
   self.pipe.text_encoder.eval()
  pe,ti=super().encode_prompt(prompt)
  self.pipe=None
  temp=path.with_suffix('.'+str(os.getpid())+'.npz')
  np.savez(temp,pe=pe.detach().cpu().numpy(),ti=ti.detach().cpu().numpy());os.replace(temp,path)
  return pe,ti
 @torch.no_grad()
 def restore(self, image, prompt="", rsr=1.0, flowT=20, seed=42, upscale=4,
             process_size=512, align="adain"):
     torch.manual_seed(seed)
     torch.cuda.manual_seed_all(seed)
     pe, ti = self.encode_prompt(prompt)
     scheduler = self.make_scheduler(rsr, flowT)
     lq=torch.from_numpy(image).permute(2,0,1)[None].to(self.device,torch.float32)/65535
     lq=torch.nn.functional.interpolate(lq,scale_factor=4,mode="bicubic",align_corners=False).clamp_(0,1)
     reference=lq
     lq = (lq * 2 - 1).to(dtype=self.dtype)

     with self.accelerator.autocast(autocast_handler=AutocastKwargs(enabled=True)):
         lq_lat, lq_ids = prepare_image_latents(
             vae=self.vae, images=lq, device=self.device, dtype=self.vae.dtype
         )
     noise, noise_ids = prepare_latents_from_image_latents(
         image_latents=lq_lat, image_ids=lq_ids, device=self.device, dtype=self.vae.dtype
     )
     acc = 1.0 / (1.0 + scheduler.rsr)
     latent = (1.0 - acc) * lq_lat + acc * noise
     for i, t in enumerate(scheduler.timesteps):
         timestep = t.expand(latent.shape[0]).to(device=latent.device)
         sigma, sigma_next = scheduler.sigmas[i], scheduler.sigmas[i + 1]
         with self.accelerator.autocast(autocast_handler=AutocastKwargs(enabled=True)):
             latent_model_input = torch.cat([latent, lq_lat], dim=1).to(self.vae.dtype)
             latent_image_ids = torch.cat([noise_ids, lq_ids], dim=1)
             with self.transformer.cache_context("cond"):
                 resv = self.transformer(
                     hidden_states=latent_model_input,
                     timestep=timestep / 1000,
                     guidance=None,
                     encoder_hidden_states=pe,
                     txt_ids=ti,
                     img_ids=latent_image_ids,
                     return_dict=False,
                 )[0]
             resv = resv[:, : latent.size(1)]
         latent = latent + (sigma_next - sigma) * resv
     with self.accelerator.autocast(autocast_handler=AutocastKwargs(enabled=True)):
         out = decode_vae_image(vae=self.vae, latents=latent, latent_ids=noise_ids)
     result=out.float().mul(.5).add(.5)
     if not torch.isfinite(result).all():raise ValueError("生成出现无效像素")
     def moments(t):
      return t.mean((2,3),keepdim=True),t.std((2,3),keepdim=True).clamp(min=1e-5)
     x,s=moments(result);target,r=moments(reference)
     result=((result-x)/s*r+target).clamp_(0,1)
     if upscale==1:result=torch.nn.functional.avg_pool2d(result,4)
     return result[0].permute(1,2,0).cpu().numpy()

model=LocalEngine()

say(loaded=model.load_seconds)
for line in sys.stdin:
 try:
  job=json.loads(line)
  im=np.load(job['file'],allow_pickle=False)
  assert im.dtype==np.uint16 and im.ndim==3 and im.shape[2]==3
  h,w=im.shape[:2];scale=job.get('scale',4)
  step=144
  jobs=[(x,y) for y in range(0,h,step) for x in range(0,w,step)]
  padded=np.pad(im,((16,176),(16,176),(0,0)),mode='reflect')
  layer=np.zeros((h*scale,w*scale,3),np.float32);weights=np.zeros((h*scale,w*scale,1),np.float32)
  for i,(x,y) in enumerate(jobs):
   sx=min(176,max(128,((w-x+35)//4)*4));sy=min(176,max(128,((h-y+35)//4)*4))
   b=model.restore(padded[y:y+sy,x:x+sx],prompt=job['prompt'],flowT=job['steps'],rsr=job['rsr'],seed=job.get('seed',42),upscale=scale)
   X,Y=(x-16)*scale,(y-16)*scale
   l,r=max(0,X),min(w*scale,X+sx*scale);t,u=max(0,Y),min(h*scale,Y+sy*scale)
   def fade(n):return np.minimum(1,np.minimum(np.arange(n)+1,np.arange(n,0,-1))/(32*scale))
   f=(fade(sy*scale)[:,None]*fade(sx*scale)[None,:])[t-Y:u-Y,l-X:r-X,None]
   layer[t:u,l:r]+=b[t-Y:u-Y,l-X:r-X]*f;weights[t:u,l:r]+=f
   say(tile=i+1,total=len(jobs))
  if weights.min()<=0:raise ValueError("分块覆盖不完整")
  layer/=weights;layer*=65535;layer+=.5
  np.save(job['out'],layer.clip(0,65535,out=layer).astype('uint16'))
  del im,layer,weights,padded
  say(done=True)
 except Exception as e:
  import traceback
  traceback.print_exc()
  say(error=str(e))
