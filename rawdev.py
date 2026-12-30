"""Linear P3 camera negatives. Only the reader sees the sensor mosaic."""
from functools import lru_cache
import cv2,ctypes,threading
arrival=threading.local()
from pathlib import Path
try:
 _native=ctypes.CDLL(str(Path(__file__).with_suffix('.dll'))).develop
 _native.argtypes=[ctypes.c_void_p]*3+[ctypes.c_size_t,ctypes.c_void_p]+[ctypes.c_float]*5
 _native.restype=None
except (OSError,AttributeError):_native=None
import numpy as np

# One small record per file fingerprint, never a global current-camera setting.
calibration={}

def read(path,key):
 import rawpy
 with rawpy.imread(str(path)) as r:
  wb=r.camera_whitebalance
  if not wb or min(wb[:3])<=0:wb=r.daylight_whitebalance
  # LibRaw normalizes balances to their largest multiplier in non-clip
  # highlight modes. Restore the green reference and allow one stop of
  # scene headroom above diffuse white, without an image-dependent stretch.
  scale=2*max(wb[:3])/wb[1] if wb and wb[1]>0 else 2.
  opts=dict(output_color=rawpy.ColorSpace.P3D65,output_bps=16,
   gamma=(1,1),use_camera_wb=True,no_auto_bright=True,adjust_maximum_thr=0.,
   highlight_mode=rawpy.HighlightMode.Blend)
  # AHD and the export pipeline always see the untouched full sensor data.
  early=getattr(arrival,'show',None)
  if early and (not callable(getattr(arrival,'needed',None)) or arrival.needed()) and path.suffix.lower()=='.arw' and r.raw_pattern is not None and r.raw_pattern.shape==(2,2):
   try:
    draft=r.postprocess(half_size=True,**opts)
    calibration[key]=(min(16.,max(2.,float(scale))),int(draft.max())/65535)
    early(draft)
    del draft
   except Exception:pass
  linear=r.postprocess(half_size=False,**opts)
  calibration[key]=(min(16.,max(2.,float(scale))),int(linear.max())/65535)
  return linear

@lru_cache(1)
def response():
 x=np.arange(65536,dtype=np.float32)/65535
 encode=np.where(x<.0031308,12.92*x,1.055*x**(1/2.4)-.055)
 return (encode*65535+.5).astype(np.uint16)

def develop(a,key,d,want_gain=True):
 # a is linear, already oriented, cropped and sampled to the requested ROI.
 # Expose and balance before the shoulder. One ratio for RGB keeps hue
 # stable. The gain reconstructs the linear exposure, not a luminance guess.
 scale,_=calibration[key]
 temp=float(d.get('warm',0))/100
 tint=float(d.get('tint',0))/100
 stops=np.float32([.48*temp+.13*tint,-.33*tint,-.48*temp+.09*tint])
 factors=np.exp2(stops+float(d.get('ev',0)))*np.float32(scale/65535)
 knee=.84-.68*np.clip(float(d.get('rawRecovery',50))/100,0,1)
 knee=np.float32(knee)
 high=float(d.get('high',0))/100
 encode=response()
 h,w=a.shape[:2]
 rgb=np.empty(a.shape,np.uint16)
 gain=np.empty((h,w),np.float32) if want_gain else None
 if _native and a.dtype==np.uint16 and a.shape==(h,w,3) and a.flags.c_contiguous:
  _native(a.ctypes.data,rgb.ctypes.data,gain.ctypes.data if want_gain else None,h*w,encode.ctypes.data,*factors,knee,high)
  return rgb,gain
 for j in range(0,h,128):
  sl=slice(j,j+128)
  scene=a[sl].astype(np.float32)
  scene*=factors
  peak=cv2.max(cv2.max(scene[:,:,0],scene[:,:,1]),scene[:,:,2])
  if high:
   lift=np.exp2(np.float32(high*1.6)*peak/(peak+.65))
   scene*=lift[:,:,None];peak*=lift
  over=np.maximum(peak-knee,0)
  # Smooth shoulder with a unit slope at the join and an asymptote at 1.
  ratio=1-(over/(1-knee+over))*(over/np.maximum(peak,1e-8))
  if want_gain:gain[sl]=-np.log2(np.maximum(ratio,1/16))
  scene*=ratio[:,:,None]
  rgb[sl]=encode[np.clip(scene*65535+.5,0,65535).astype(np.uint16)]
 return rgb,gain

def preview(a,key):
 return develop(a,key,{},False)[0] if key in calibration else a

def remaining(d):
 return {k:v for k,v in d.items() if k not in ('ev','warm','tint','high','synthetic')}

def prepare(a,key,d,aux):
 if key not in calibration:return a,d,aux
 need=bool(d.get('hdr') or any(m.get('type')=='gain' for m in d.get('masks',[])))
 rgb,gain=develop(a,key,d,need)
 tuned=remaining(d)
 return rgb,tuned,{**aux,'rawGain':gain}

def info(key):
 scale,maximum=calibration[key]
 return dict(linearRaw=True,peak=max(1.,maximum*scale))
