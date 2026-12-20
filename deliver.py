from studio import *
s=HOME/'Samples'
f=Path(state['last'][1]);k=ident(f);paths[k]=f
d={**state[k],'model':5,'genSize':0,'up':False,'steps':6,'mix':24}
native=cached_scene(k,d)
assert native is not None and native.shape==full(k).shape
dst=output(k,d,dict(format='pq',quality=97),s)
obj=pillow_heif.open_heif(dst,convert_hdr_to_8bit=False)
print(dst,obj.size,obj.info['bit_depth'],obj.info['nclx_profile']['transfer_characteristics'])
data=tifffile.memmap(next(s.glob('*.tif')),mode='r')
print(data.shape,data.max(),data.dtype)
assert np.isfinite(data).all()
for j,(x,y) in enumerate([(762,2935),(1490,1590)]):
 for idx,settings in enumerate([{**d,'model':-1},{**d,'genSize':512},d]):
  a=full(k)[y-100:y+100,x-100:x+100].copy()
  if idx:a=scene_mix(a,cached_scene(k,settings),settings,(3024,4032,x-100,y-100,200))
  a=process(a,settings,patch=(3024,4032,x-100,y-100,200))
  b,_=hdr.finish(a,settings,hdr.maps(f,k),patch=(3024,4032,x-100,y-100,200))
  write(b,HOME/'validation'/f'detail-{j}-{idx}.png','png',97)
