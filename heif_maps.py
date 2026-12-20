import sys,re,os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent/'heif'))
import pillow_heif as heif
import numpy as np
src=Path(sys.argv[1]);out=Path(sys.argv[2]);f=heif.open_heif(src)
m=re.search(rb'<HDRGainMap:HDRGainMapHeadroom>([.0-9]+)<',src.read_bytes())
a={'headroom':float(m[1]) if m else 1.}
for k,ids in f.info.get('aux',{}).items():
 for n in ('hdrgainmap','semanticskymatte'):
  if k.endswith(n):
   x=np.asarray(f[0].get_aux_image(ids[0]))
   if x.ndim==2 and x.dtype==np.uint8:a[n]=x
np.savez(out,**a)
