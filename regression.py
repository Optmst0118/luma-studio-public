from studio import *
import subprocess
def check():
 f=Path(state['last'][0]);k=ident(f);paths[k]=f
 src=small(full(k),920)
 d={**state[k],'curves':{'green':[[0,0],[1,1]],'rgb':[[0,0],[.22,.17],[.5,.6],[.77,.83],[1,1]]},'hsl4l':13,'mid':-4}
 data=process(src,d)
 assert data.dtype==np.uint16 and np.abs(data.astype(float)-src).mean()>200
 hd=hdr.maps(f,k)
 for t in ('light','shade','sky','color','brush','gradient','radial','gain'):
  layer=dict(type=t,ev=.4,opacity=83,sample=[.4,.4,.4],strokes=[dict(pts=[[.3,.3],[.5,.5]],r=6,v=1)],touches=[dict(pts=[[.1,.2],[.3,.2]],r=3,v=1),dict(pts=[[.15,.2],[.22,.2]],r=2,v=0)])
  D=dict(hdr=True,masks=[layer])
  side=[]
  out,g=hdr.finish(data.copy(),D,hd,0,preview=lambda c:side.extend(meter(c)))
  clear,gm=hdr.finish(data.copy(),D,hd)
  assert side==meter(clear) and np.array_equal(g,gm) and cv2.absdiff(clear,out).max()>0
  print('mask ok',t,flush=True)
 z=process(src,dict(curves={'rgb':[[0,0],[.5,.5],[1,1]]}))
 assert np.array_equal(src,z)
 p=output(k,d,dict(format='hdr',exif=True,quality=97,limit=1440),HOME/'validation')
 im=Image.open(p);print('profile',ImageCms.getProfileName(ImageCms.ImageCmsProfile(BytesIO(im.info['icc_profile']))))
 assert 34853 not in im.getexif() and im.getexif().get_ifd(34665)[40961]==65535
 subprocess.run(['ultrahdr_app.exe','-m','1','-j',str(p),'-o','0','-O','4','-z',str(HOME/'validation'/'p3-validation.raw')],check=True)
 assert hdr.info(p,ident(p))['ultra']
 for f in [HOME/'validation'/'sony.ARW',HOME/'validation'/'lr.dng']:
  if f.exists():
   img=decode(f);print(f.name,img.shape,img.dtype,flush=True)
   assert img.dtype==np.uint16 and img.shape[1]==7008
   del img
 print('Passed',flush=True)
if __name__=='__main__':check()
