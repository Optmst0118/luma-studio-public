from studio import *
folder=HOME/'Samples'/'冲印'
folder.mkdir(exist_ok=True,parents=True)
for j,name in enumerate(state['last'][:2]):
 f=Path(name);k=ident(f);paths[k]=f
 d={**state[k],'film':(2,4)[j],'amount':65,'paperEV':.1,'negativeEV':.15,'paperWarm':8}
 assert d.get('model',-1)<0 or cached_scene(k,d) is not None
 config=dict(paper=j,dpi=300,margin=3,cover=bool(j),landscape=False,x=50,y=40)
 file=output(k,d,dict(format='print',layout=config,capture=True,naming='qwen',customTitle=['Ektar100_海岸','Portra400_沙滩'][j]),folder)
 with Image.open(file) as im:
  assert im.size==[(1200,1800),(1500,2100)][j]
  assert im.info['icc_profile']==SRGB.tobytes() and im.info['dpi']==(300,300)
  assert im.getpixel((1,1))==(255,255,255) and naming.capture(f)==naming.capture(file)
  print(file.name,im.size,im.info['dpi'])
 if j==0:assert subprocess.run([str(HOME/'PhotoPrint.exe'),str(file),'--check']).returncode==0
for i in range(6):
 a=small(full(k),420)
 opts=dict(film=i+1,amount=65)
 b=process(a,opts)
 assert b.dtype==np.uint16 and not np.array_equal(a,b)
 for key in ['negativeEV','paperEV','paperWarm','paperContrast']:
  r=process(a,{**opts,key:1})
  assert not np.array_equal(b,r)
print('six film tests and printer sizing passed')
