from studio import *
folder=HOME/'Samples'/'拍立得'
folder.mkdir(exist_ok=True,parents=True)
for idx in range(13):
 cfg=dict(paper=idx,dpi=300,margin=3,cover=True,landscape=False,x=50,y=50)
 width,height,m,dpi=photoprint.dimensions(cfg)
 out=HOME/'validation'/('paper-'+str(idx)+'.jpg')
 photoprint.save_page(np.zeros((400,300,3),np.uint16),out,cfg,SRGB.tobytes(),b'')
 im=Image.open(out)
 assert im.size==(width,height)
 if idx in [5,6,7]:
  iw,ih=photoprint.STOCK[idx]['window']
  bounds=ImageOps.invert(im.convert('L')).point(lambda v:255 if v>127 else 0).getbbox()
  assert abs(bounds[2]-bounds[0]-iw*dpi/25.4)<1 and abs(bounds[3]-bounds[1]-ih*dpi/25.4)<1 and bounds[1]<height-bounds[3]
  f=Path(state['last'][0]);k=ident(f);paths[k]=f
  file=output(k,state[k],dict(format='print',layout=cfg,naming='date',capture=True,customTitle=photoprint.STOCK[idx]['name']),folder)
  im=Image.open(file)
  assert im.size==(width,height) and im.info['icc_profile']==SRGB.tobytes() and im.info['dpi']==(300,300)
  print(file.name,im.size,bounds)
print('13 presets verified')
