"""Print finish works only on the visible image inside the final aperture."""
import base64,cv2,numpy as np
from photo import process

def finish(frame,fx):
 if not fx:return frame
 params={name:fx[name] for name in ('vignette','vCenter','vFeather','fade','grain','glow','emulsion') if name in fx}
 if any(fx.get(k) for k in ('paperEV','paperContrast','paperWarm')):
  # Three small tables keep the finishing pass bounded even on full-size scans.
  levels=np.arange(65536,dtype=np.float32)/65535
  levels=(.42+(levels-.42)*(1+fx.get('paperContrast',0)*.0045))*2**(-fx.get('paperEV',0)/2.2)
  frame=frame.copy()
  for ch,sign in enumerate([1,0,-1]):
   lut=np.uint16(np.clip((levels+sign*fx.get('paperWarm',0)*.00045)*65535+.5,0,65535))
   frame[:,:,ch]=lut[frame[:,:,ch]]
 return process(frame,params) if params else frame

def proof(data,fx):
 # A bounded, display-only proxy. Export never uses this JPEG.
 if len(data)>10000000:raise ValueError('proof')
 image=cv2.imdecode(np.frombuffer(base64.b64decode(data),np.uint8),cv2.IMREAD_COLOR)
 if image is None or max(image.shape)>2304:raise ValueError('proof')
 rgb=cv2.cvtColor(image,cv2.COLOR_BGR2RGB).astype(np.uint16)*257
 result=cv2.convertScaleAbs(finish(rgb,fx),alpha=1/257)
 return base64.b64encode(cv2.imencode('.jpg',cv2.cvtColor(result,cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,97,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])[1]).decode('ascii')
