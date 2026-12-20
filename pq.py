"""PQ image bridge. P3-D65, SDR diffuse white at 203 cd/m²."""
import numpy as np
M1,M2=2610/16384,2523/32
C1,C2,C3=3424/4096,2413/128,2392/128
def pq(linear):
 v=np.power(np.maximum(0,linear)*(203/10000),M1)
 return np.power((C1+C2*v)/(1+C3*v),M2)
def unpq(signal):
 v=np.power(signal,1/M2)
 return np.power(np.maximum(0,v-C1)/(C2-C3*v),1/M1)*(10000/203)
def srgb(v):
 return np.where(v<.0031308,v*12.92,1.055*np.power(v.clip(0,1),1/2.4)-.055)
def toheic(base,gain,path,quality,exif=b''):
 import pillow_heif
 h,w=base.shape[:2]
 result=np.empty_like(base)
 table=np.arange(65536,dtype=np.float32)/65535
 table=np.where(table<.04045,table/12.92,((table+.055)/1.055)**2.4)
 for j in range(0,h,96):
  a=table[base[j:j+96]]*np.exp2(gain[j:j+96,:,None])
  result[j:j+96]=((pq(a)*1023+.5).clip(0,1023).astype('uint16')<<6)
 owner=pillow_heif.from_bytes('RGB;16',(w,h),result.tobytes())
 if exif:owner.info['exif']=exif
 owner.save(str(path),save_nclx_profile=True,quality=quality,chroma='444',matrix_coefficients=1,color_primaries=12,transfer_characteristics=16,full_range_flag=1,enc_params={'preset':'fast'})
 check=pillow_heif.open_heif(path,convert_hdr_to_8bit=False)
 n=check.info.get('nclx_profile',{})
 if check.info['bit_depth']<10 or n.get('transfer_characteristics')!=16 or n.get('color_primaries')!=12:raise ValueError('HDR HEIC 元数据校验失败')
def split(image,depth=0,prim=12):
 import cv2
 h,w=image.shape[:2]
 base=np.empty((h,w,3),np.uint16);gain=np.empty((h,w),np.float32)
 table=unpq(np.arange(65536,dtype=np.float64)/((2**depth-1)<<(16-depth))).astype(np.float32) if depth else None
 for i in range(0,h,96):
  chunk=image[i:i+96]
  v=table[chunk] if depth else chunk.astype(np.float32)
  if not np.isfinite(v).all():raise ValueError('文件中存在非有限像素')
  if prim==9:v=cv2.transform(v,np.array([[1.34358,-.28218,-.0614],[-.06530,1.07579,-.01049],[.00282,-.01960,1.01678]],np.float32))
  mul=np.max(v,axis=2).clip(1,16)
  gain[i:i+96]=np.log2(mul)
  base[i:i+96]=(srgb(v/mul[:,:,None]).clip(0,1)*65535+.5).astype('uint16')
 return base,gain
