from studio import *
import tempfile,sys
def verify():
 target=HOME/'Samples'/'手写拍立得';target.mkdir(parents=True,exist_ok=True)
 samples=sorted((HOME/'Samples'/'分享成片').glob('*.jpg'))[:2]
 assert len(samples)==2
 with tempfile.TemporaryDirectory() as temp:
  from shutil import copyfile
  root=Path(temp);dc=root/'DCIM'/'100APPLE';dc.mkdir(parents=True)
  copyfile(samples[0],dc/'IMG_0001.JPG');copyfile(samples[1],dc/'IMG_0002.JPG')
  (dc/'notes.txt').write_text('skip')
  source=sources.source(root,True)
  assert source['card'] and source['path']==str(dc.parent)
  assert len(list(sources.photos(dc.parent,True,EXT)))==2 and not list(sources.photos(dc.parent,False,EXT))
  msg={};sources.list_folder({'path':str(dc),'key':1},EXT,lambda **kw:msg.update(kw))
  assert msg['browser']['count']==2
 print('DCIM scan passed')
 batch=[]
 for i,f in enumerate(samples):
  k=ident(f);paths[k]=f
  cfg=dict(paper=6,dpi=300,margin=0,landscape=False,cover=True,zoom=1.36 if i else 1.08,x=25+i*45,y=10+i*60,caption=dict(autoDate=True,place='',text='海风吹过的那一天',font='pen',ink='blue'))
  batch.append(dict(id=k,d={'model':-1},layout=cfg))
  assert prepare_layout(f,cfg)['caption']['date']=='2026.12.11'
  a=small(full(k),820)
  pixels(a,None,HOME/'validation'/('frame%d.pix'%i))
  print('size',a.shape)
 import studio
 studio.destination=target
 busy.acquire()
 run(dict(op='export',format='print',capture=True,batch=batch,naming='date'))
 assert len(receipts)==2
 for f in receipts:
  im=Image.open(f)
  assert im.size==(850,1016) and im.info['dpi']==(300,300) and im.info['icc_profile']==SRGB.tobytes()
  assert np.min(np.array(im)[820:])<100
  print(f)
 a=np.indices((700,800))[1].astype(np.uint16)*78
 a=np.repeat(a[:,:,None],3,axis=2)
 for j in [5,6,7]:
  v=[]
  for x in [0,100]:
   p=HOME/'validation'/'drag.jpg'
   photoprint.save_page(a,p,dict(paper=j,dpi=300,zoom=2,x=x,y=50,cover=True),SRGB.tobytes(),b'')
   im=Image.open(p);v.append(im.getpixel((im.width//2,im.height//2))[0])
  assert v[1]-v[0]>80
 print('print batch and independent crops passed')
if __name__=='__main__':verify()
