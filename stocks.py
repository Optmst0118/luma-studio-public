"""Original, display-referred P3 color recipes and user-provided 3D LUTs.
IDs 1..6 belong to the existing Spektrafilm profiles. Never compact IDs.
"""
import os,hashlib,functools,uuid,io,re
from pathlib import Path
import numpy as np
ROOT=Path(os.environ['LOCALAPPDATA'])/'Luma'/'Stocks'
# Six anchor densities (toe to white), chroma, shadow/highlight biases,
# red/green/blue response. For monochrome the response is the filter vector.
PROFILES={
 7:((.040,.164,.338,.568,.798,.964),.81,(-.019,.008,.025),(.045,.018,-.028),(1.05,1.00,.97)),
 8:((.018,.120,.276,.504,.798,.986),1.16,(-.028,.012,.022),(.007,.031,.011),(.95,1.13,1.04)),
 9:((.029,.138,.325,.598,.845,.996),.99,(.043,-.004,-.026),(.058,.024,-.041),(1.16,1.00,.89)),
 10:((.070,.182,.346,.529,.748,.959),.67,(.005,.014,.026),(.022,.000,.006),(1.04,.95,1.06)),
 11:((.009,.095,.257,.531,.836,.996),1.29,(-.021,-.015,.022),(.021,.002,-.018),(1.11,1.04,1.14)),
 12:((.033,.143,.311,.565,.812,.987),.97,(-.041,.029,.052),(.017,.012,-.013),(.95,1.02,1.16)),
 13:((.016,.091,.239,.475,.743,.928),.89,(-.066,.023,.067),(.072,.023,-.040),(1.17,.92,1.13)),
 14:((.039,.117,.274,.539,.795,.951),.75,(.033,-.027,.073),(.080,-.003,-.048),(1.21,.88,1.23)),
 15:((.019,.112,.265,.476,.758,.916),.57,(-.013,.028,.023),(.027,.018,-.022),(.91,1.09,.92)),
 16:((.058,.175,.369,.617,.829,.988),.76,(.038,-.012,.003),(.031,-.018,.010),(1.13,.91,1.05)),
 17:((.014,.114,.286,.538,.814,.986),0,(0,0,0),(0,0,0),(.30,.59,.11)),
 18:((.004,.058,.190,.486,.850,1),0,(0,0,0),(0,0,0),(.55,.38,.07)),
 19:((.054,.185,.347,.559,.774,.944),0,(.026,.006,-.013),(.054,.017,-.036),(.22,.63,.15)),
 20:((.012,.093,.239,.521,.792,.983),0,(-.014,.003,.026),(-.003,.009,.021),(.12,.48,.40)),
}
def develop(x,index,ev):
 curve,sat,cold,warm,sensitivity=PROFILES[index]
 rgb=np.maximum(x,0)*np.float32(2**(ev/2.2))
 meter=np.array((.229,.692,.079) if sat else sensitivity,np.float32)
 y=np.sum(rgb*meter,axis=1,keepdims=True)
 t=np.interp(y,[0,.14,.30,.52,.78,1],curve).astype(np.float32)
 out=t+(rgb-y)*np.asarray(sensitivity,np.float32)*sat
 shadows=(1-t)**2;lights=t*t
 out+=(shadows*np.asarray(cold,np.float32)+lights*np.asarray(warm,np.float32))*(4*t*(1-t))**.45
 return out

def available():
 if not ROOT.is_dir():return {}
 return {int(p.name.split('-',1)[0]):p for p in ROOT.glob('*.cube') if re.fullmatch(r'[0-9]{10,16}-.+\.cube',p.name) and not p.is_symlink() and p.is_file()}
def catalog():
 return [{'id':k,'name':v.stem.split('-',1)[1]} for k,v in sorted(available().items(),key=lambda kv:kv[1].stem.casefold())]
def parse(data):
 if len(data)>24*1024*1024:raise ValueError
 size=0;rows=[];limits={'DOMAIN_MIN':0,'DOMAIN_MAX':1}
 for line in data.decode('utf-8-sig',errors='replace').splitlines():
  fields=line.partition('#')[0].strip().split()
  if not fields:continue
  kind=fields[0].upper()
  if kind=='TITLE':continue
  if kind=='LUT_3D_SIZE' and not size:
   size=int(fields[1])
   if not 2<=size<=65:raise ValueError
  elif kind in limits:
   if len(fields)!=4 or any(float(s)!=limits[kind] for s in fields[1:]):raise ValueError
  elif kind=='LUT_3D_INPUT_RANGE':
   if list(map(float,fields[1:]))!=[0,1]:raise ValueError
  else:
   if not size or len(fields)!=3 or len(rows)>=size**3:raise ValueError
   rows.append(' '.join(fields))
 if not size or len(rows)!=size**3:raise ValueError
 a=np.loadtxt(io.StringIO('\n'.join(rows)),dtype='float32')
 if a.shape!=(size**3,3) or not np.isfinite(a).all() or np.max(np.abs(a))>16:raise ValueError
 return np.ascontiguousarray(a.clip(0,1).reshape(size,size,size,3).transpose(2,1,0,3))
@functools.lru_cache(maxsize=6)
def lut(index):
 p=available().get(index)
 if not p:raise ValueError('找不到导入的胶片，请重新导入对应的 .cube 文件')
 data=p.read_bytes()
 if stock_id(data)!=index:raise ValueError('胶片文件已更改，请重新导入')
 return parse(data)
def stock_id(data):
 return int.from_bytes(hashlib.blake2s(data,digest_size=6).digest(),'big')+10**10
def install(paths,emit):
 ok=[];failed=0
 for value in paths:
  try:
   p=Path(value)
   if p.suffix.lower()!='.cube' or not p.is_file() or p.stat().st_size>24*1024*1024:raise ValueError
   data=p.read_bytes();key=stock_id(data)
   if key not in available():
    parse(data)
    ROOT.mkdir(exist_ok=True,parents=True)
    name=re.sub(r'[^ \w.()+-]','',p.stem).strip(' .')[:70] or 'LUT'
    dest=ROOT/(str(key)+'-'+name+'.cube');part=ROOT/(uuid.uuid4().hex+'.part')
    try:
     part.write_bytes(data);part.rename(dest)
    finally:part.unlink(missing_ok=True)
   ok.append(key)
  except (OSError,ValueError,IndexError,OverflowError):failed+=1
 emit(customStocks=catalog(),stockAdded=ok,stockFailed=failed)
