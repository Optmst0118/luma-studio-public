from studio import *
dst=HOME/'Samples'/'Share'
dst.mkdir(parents=True,exist_ok=True)
for name in state['last'][:2]:
 f=Path(name);k=ident(f);paths[k]=f;d=state[k]
 assert d.get('model',-1)<0 or cached_scene(k,d) is not None
 for fmt in ['jpg','spng','spng16','stif','p3jpg','png','tif']:
  target=dst if fmt in ['jpg','spng'] else HOME/'validation'/fmt
  target.mkdir(exist_ok=True)
  file=output(k,d,dict(format=fmt,exif=True,quality=96,limit=0 if target==dst else 700),target)
  with Image.open(file) as im:
   icc=im.info.get('icc_profile') or im.tag_v2[34675]
   assert icc==(SRGB.tobytes() if fmt in ('jpg','spng','spng16','stif') else P3)
   print(fmt,file.name,im.size,cv2.imdecode(np.fromfile(file,np.uint8),-1).dtype,flush=True)
   if fmt=='jpg':jpeg=np.array(im,dtype='int16')
   if fmt=='spng':
    diff=cv2.absdiff(jpeg,np.array(im,dtype='int16'))
    print('JPEG vs PNG MAE',diff.mean(axis=(0,1)),flush=True)
