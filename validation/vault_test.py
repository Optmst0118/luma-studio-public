"""Run with the Luma Python runtime. Uses a disposable directory only."""
from pathlib import Path
import tempfile,sys,time,json
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import vault

def trial():
 with tempfile.TemporaryDirectory() as name:
  base=Path(name)
  def make():
   return vault.Library(base,lambda **q: None)
  v=make()
  v.journal=base/'raw-queue-999999.json'
  v.configure(dict(paths=[str(base/'other')],cap=1))
  assert v.cap==1 and v.path==base/'other'/'Luma RAW Previews'
  k='demo'
  x=np.arange(3600,dtype=np.uint16).reshape(30,40,3)
  y=np.arange(4800,dtype=np.uint16).reshape(30,40,4)
  info=dict(size=[40,30],cal=[4,.82],exif='',peakEV=1.3)
  key=vault.spec(k,{},3072)
  assert key==vault.spec(k,dict(ev=1,film=1,masks=[{}],printFX=dict(grain=70)),3072)
  assert key!=vault.spec(k,dict(crop=20),3072)
  assert key!=vault.spec('changed',{},3072)
  assert v.put(key,k,x,y,info,v.epoch)
  w=make()
  assert w.path==v.path and w.cap==1
  h,xx,yy=w.read(k,{},3072)
  assert np.array_equal(x,xx) and np.array_equal(y,yy)
  # A corrupted display entry must never be shown.
  fp=w.path/(key+'.lvp')
  with fp.open('r+b') as f:f.seek(-1,2);f.write(b'\x99')
  assert w.read(k,{},3072) is None and not fp.exists()
  assert v.put(key,k,x,y,info,v.epoch)
  untouched=v.path/'camera.ARW'
  untouched.write_bytes(b'original')
  other=v.path/'misc.lvp';other.write_bytes(b'not a cache')
  second=vault.spec('second',{},3072)
  assert v.put(second,'second',x,y,info,v.epoch)
  v.trim(1024**3-(x.nbytes+y.nbytes+vault.HEADER))
  assert v.count==1
  epoch=v.epoch
  v.configure({'clear':True})
  assert not v.put(key,k,x,y,info,epoch)
  assert untouched.read_bytes()==b'original' and other.is_file() and v.count==0
  # Restore pending work across settings changes and a restart.
  v.enqueue([('a',untouched,{}),('b',untouched,{})]);v.configure(dict(enabled=False));v.close()
  done=[]
  w=make();w.launch(lambda key,k,*args:done.append(k) or True,lambda:False)
  assert len(w.queue)==2 and not done and not w.enabled
  w.configure(dict(enabled=True))
  for _ in range(100):
   if w.done==2:break
   time.sleep(.025)
  assert done==['a','b'] and w.done==2
  w.close()
  assert not w.journal.exists()
  print('PASS preview storage, quota, integrity, clearing, pause, recovery')
if __name__=='__main__':trial()
