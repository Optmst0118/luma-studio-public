from studio import *
if __name__=='__main__':
 out=HOME/'Samples';out.mkdir(exist_ok=True)
 f=Path(state['last'][1])
 assert f.name.startswith('087BEA7E-')
 k=ident(f);paths[k]=f
 d={**state[k],'model':5,'genSize':0,'up':False,'steps':6,'mix':24}
 start=time.perf_counter()
 try:
  p=stage_scene(k,d)
  a=np.load(p,mmap_mode='r',allow_pickle=False)
  print('native complete',a.shape,a.dtype,time.perf_counter()-start,flush=True)
  assert a.shape==full(k).shape and a.dtype==np.uint16
  for fmt in ['hdr','linear']:
   print(output(k,d,dict(format=fmt,quality=98),out),flush=True)
  print('elapsed',time.perf_counter()-start,flush=True)
 finally:ml.release()
