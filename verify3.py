from studio import *
from pq import unpq
out=HOME/'Samples';out.mkdir(exist_ok=True)
def assertdepth(a):
 assert a.dtype==np.uint16 and len(np.unique(a))>1024
def sampleset():
 print('GPU and HDR target',displayinfo.outputs(),flush=True)
 for i,p in enumerate(state['last'][:2]):
  f=Path(p);k=ident(f);paths[k]=f
  d={**state[k],'model':5,'mix':24,'up':False,'genSize':512,'steps':6}
  print('cached',genkey(k,d),genkey(k,d).exists(),flush=True)
  assert cached_scene(k,d) is not None
  orig=full(k)
  raw=pillow_heif.open_heif(f,convert_hdr_to_8bit=False)
  assert np.array_equal(orig,np.asarray(raw).astype(np.uint16)*257)
  print(f.name,orig.shape,'source',raw.info.get('bit_depth'),ImageCms.getProfileName(ImageCms.ImageCmsProfile(BytesIO(raw.info['icc_profile']))),flush=True)
  del raw
  source=small(orig,1000)
  data=process(source,{**d,'curves':{'rgb':[[0,0],[.2,.18],[.8,.82],[1,1]],'g':[[0,0],[.4,.42],[1,1]]}})
  a,g=hdr.finish(data,d,hdr.maps(f,k))
  assertdepth(a)
  for fmt in ['tif','png','linear','pq']:
   dst=HOME/'validation'/('sample-'+str(i)+'-HDR.'+dict(tif='tif',png='png',linear='tiff',pq='heic')[fmt])
   if fmt in ['tif','png']:write(a,dst,fmt,96)
   else:hdr.save_hdr(a,g,dst,fmt,97)
   b=decode(dst)
   if fmt in ['tif','png']:
    print(fmt,'max delta',cv2.absdiff(a,b).max(),'ICC',ImageCms.getProfileName(ImageCms.ImageCmsProfile(BytesIO(Image.open(dst).info['icc_profile']))))
    assert np.array_equal(a,b)
   else:
    rgb,gg=hdr.finish(b.copy(),dict(hdr=True,fill=0,compress=0),hdr.maps(dst,ident(dst)))
    ref=hdr.srgb_decode(a.astype(np.float32)/65535)*np.exp2(g[:,:,None])
    res=hdr.srgb_decode(rgb.astype(np.float32)/65535)*np.exp2(gg[:,:,None])
    print(fmt,'peak',res.max(),'mean error',abs(ref-res).mean(),flush=True)
    assert res.max()>1
    assert abs(ref-res).mean() < (.001 if fmt=='linear' else .035)
  for fmt in ['pq','linear']:
   base=out/('Fast'+str(i+1))
   base.mkdir(exist_ok=True)
   p=output(k,d,dict(format=fmt,quality=97),base)
   if fmt=='pq':
    obj=pillow_heif.open_heif(p,convert_hdr_to_8bit=False)
    print('PQ',p.name,obj.info['bit_depth'],obj.info['nclx_profile']['transfer_characteristics'],obj.size,flush=True)
    assert obj.info['bit_depth']==10 and obj.info['nclx_profile']['transfer_characteristics']==16
   else:
    a=tifffile.memmap(p,mode='r')
    print('Linear',a.dtype,a.shape,a.max(),flush=True)
    assert a.shape==orig.shape and a.max()>1 and a.dtype==np.float32
    del a
 print('passed',flush=True)
if __name__=='__main__':sampleset()
