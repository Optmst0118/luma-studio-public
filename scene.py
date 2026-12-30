from photo import *
from neural import Neural
def genkey(k,d):
 keys=['steps','prompt','rsr','rotation','flip','ratio','cx','cy','crop','genSize','up']
 cfg={'steps':6,'genSize':512,'prompt':'','rsr':1,'up':False}
 cfg.update({x:d[x] for x in keys if x in d})
 if d.get('seed',42)!=42:cfg.update(seed=d['seed'])
 if d.get('model',5)!=5:cfg.update(model=d['model'],draft=d.get('draft',False))
 return CACHE/('scene-'+hashlib.sha256((k+json.dumps(cfg,sort_keys=True)).encode()).hexdigest()[:32]+'.npy')
def run():
 m=Neural(HOME/'validation')
 try:
  for path in json.loads((HOME/'library.json').read_text())['last'][:2]:
   p=Path(path); f=pillow_heif.open_heif(p,convert_hdr_to_8bit=False);a=np.asarray(f).copy();print(a.shape,a.dtype,flush=True)
   if a.dtype==np.uint8:a=a.astype(np.uint16)*257
   a=small(a,512);t=time.perf_counter()
   b=m.run(a,dict(model=5),lambda i,n:print('tile',i,n,flush=True),threading.Event())
   print(p.name,a.shape,b.shape,b.dtype,len(np.unique(b)),time.perf_counter()-t,flush=True)
   np.save(genkey(ident(p),{}),b)
   del b
  b=m.run(a[:152,:152],dict(model=5,_scale=1),lambda i,n:print('native',i,n,flush=True),threading.Event())
  print('native shape',b.shape,b.dtype,flush=True)
 finally:m.release()
if __name__=='__main__':run()

