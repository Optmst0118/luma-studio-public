from studio import *
dest=HOME/'Samples'/'分享成片'
dest.mkdir(exist_ok=True)
for name in state['last'][:2]:
 f=Path(name);k=ident(f);paths[k]=f;d=state[k]
 print('quick',describe_photo(k,f,'smart'))
 print('qwen',describe_photo(k,f,'qwen'))
 for fmt,limit,quality,mode in [('jpg',0,96,'qwen'),('jpg',3840,90,'smart'),('spng16',0,96,'qwen'),('spng',600,96,'qwen'),('stif',600,96,'smart'),('pq',600,96,'smart')]:
  folder=dest if not limit else HOME/'validation'/'profiles'
  folder.mkdir(exist_ok=True)
  out=output(k,d,dict(format=fmt,naming=mode,quality=quality,capture=True,limit=limit),folder)
  assert abs(out.stat().st_mtime-naming.capture(f).timestamp())<1
  print(out.name,Image.open(out).size,naming.capture(out))
  if fmt in ('jpg','spng'):assert naming.capture(out)==naming.capture(f)
