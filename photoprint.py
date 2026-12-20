"""Compose an SDR print on a physical sheet. All positions are in millimetres."""
import json,cv2,numpy as np
from pathlib import Path
from PIL import Image
STOCK=json.loads(Path(__file__).with_name('papers.json').read_text('utf8'))
PAPERS=[p['size'] for p in STOCK]
def dimensions(cfg):
 i=int(cfg['paper']);dpi=int(cfg['dpi'])
 if i not in range(len(PAPERS)) or dpi not in (240,300,360,600):raise ValueError('无效纸张或分辨率')
 mm=PAPERS[i][::-1] if cfg.get('landscape') and 'window' not in STOCK[i] else PAPERS[i]
 border=float(cfg.get('margin',0))
 if 'window' in STOCK[i]:border=0
 if not 0<=border<=min(30,min(mm)/2-5):raise ValueError('白边应为 0 到 30 mm')
 return (*[round(x*dpi/25.4) for x in mm],round(border*dpi/25.4),dpi)
def save_page(a,path,cfg,profile,tags):
 W,H,m,dpi=dimensions(cfg)
 h,w=a.shape[:2];iw,ih=W-2*m,H-2*m
 window=STOCK[int(cfg['paper'])].get('window')
 top=m
 if window:
  iw,ih=[round(n*dpi/25.4) for n in window]
  top=round(5*dpi/25.4)
 # The preview and output share the same scale and anchored overflow.
 fit=max if cfg.get('cover') else min
 scale=fit(iw/w,ih/h)*max(1,min(6,float(cfg.get('zoom',1))))
 def axis(source,box,key):
  fraction=max(0,min(1,float(cfg.get(key,50))/100))
  span=min(source,box/scale)
  return (source-span)*fraction,span,max(1,min(box,round(source*scale)))
 x,cw,tw=axis(w,iw,'x');y,ch,th=axis(h,ih,'y')
 # Crop before resampling. A large zoom never allocates a six-times sheet.
 x0=round(x);y0=round(y)
 crop=a[y0:y0+max(1,round(ch)),x0:x0+max(1,round(cw))]
 scaled=cv2.resize(crop,(tw,th),interpolation=cv2.INTER_AREA if crop.shape[1]>tw else cv2.INTER_CUBIC)
 image=Image.fromarray(cv2.convertScaleAbs(scaled,alpha=1/257))
 del scaled
 im=Image.new('RGB',(W,H),'white')
 im.paste(image,((W-tw)//2,top+(ih-th)//2))
 if window and cfg.get('caption'):
  note=caption_strip(cfg['caption'],W,H-top-ih,dpi)
  im.paste(note,(0,top+ih))
 im.save(path,format='JPEG',subsampling=0,quality=98,dpi=(dpi,dpi),icc_profile=profile,exif=tags)

def contact_page(items,cfg,render,path,profile,page_no):
 from PIL import ImageDraw,ImageFont
 W,H,m,dpi=dimensions(cfg)
 cols,rows=(2,3) if cfg['perPage']==6 else (3,4)
 if W>H:cols,rows=rows,cols
 page=Image.new('RGB',(W,H),'white')
 pen=ImageDraw.Draw(page)
 u=min(W,H)
 gap=max(1,round(u*.012));m=max(m,gap)
 title=round(u*.05);caption=round(u*.032)
 cw=(W-2*m+gap)//cols-gap;ch=(H-2*m-title+gap)//rows-gap
 font=ImageFont.truetype('consola.ttf',max(10,round(u*.016)))
 pen.text((m,m),'LUMA    /    CONTACT SHEET      %02d'%page_no,font=font,fill='#28272a')
 for i,item in enumerate(items):
  x=m+(i%cols)*(cw+gap);y=m+title+(i//cols)*(ch+gap)
  pic=render(item,max(cw,ch-caption))
  pic.thumbnail((cw,ch-caption),Image.Resampling.LANCZOS)
  page.paste(pic,(x+(cw-pic.width)//2,y+(ch-caption-pic.height)//2))
  pen.text((x,y+ch-caption+gap//4),'%03d   %s'%(item['frame'],'*'*int(item['d'].get('rating',0))),font=font,fill='#60503d')
 page.save(path,format='JPEG',quality=98,subsampling=0,dpi=(dpi,dpi),icc_profile=profile)

def caption_strip(note,width,height,dpi):
 from PIL import ImageDraw,ImageFont
 import os
 strip=Image.new('RGB',(width,height),'white')
 draw=ImageDraw.Draw(strip)
 def clean(field,n):
  return ' '.join(str(note.get(field,'')).split())[:n]
 line=clean('text',40)
 sub='   ·   '.join(filter(None,[clean('date',12),clean('place',20)]))
 fonts=Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'
 mainfont={'pen':'STXINGKA.TTF','kai':'simkai.ttf','ink':'Inkfree.ttf'}.get(note.get('font'),'STXINGKA.TTF')
 ink={'black':'#383634','blue':'#263f61','brown':'#804832'}.get(note.get('ink'),'#383634')
 def draw_line(text,mid,mm,face):
  if not text:return
  if face=='Inkfree.ttf' and not text.isascii():face='STXINGKA.TTF'
  file=next((fonts/f for f in [face,'simkai.ttf','simsun.ttc','segoeui.ttf'] if (fonts/f).exists()),None)
  size=round(mm*dpi/25.4)
  font=ImageFont.truetype(str(file),size)
  limit=width-8*dpi/25.4
  length=draw.textlength(text,font=font)
  if length>limit:font=ImageFont.truetype(str(file),max(1,int(size*limit/length)))
  l,t,r,b=draw.textbbox((0,0),text,font=font)
  draw.text(((width-r-l)/2,height*mid-(b+t)/2),text,font=font,fill=ink)
 if line:
  draw_line(line,.34 if sub else .49,5.1 if sub else 6.2,mainfont)
  draw_line(sub,.73,3.35,'simkai.ttf' if not sub.isascii() else 'segoesc.ttf')
 else:draw_line(sub,.49,4.6,mainfont)
 return strip
