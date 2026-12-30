"""Read portable capture metadata, then attach it without recompressing pixels."""
import struct,zlib,os
from PIL import Image

ROOT=(270,271,272,306,315,33432)
EXPOSURE=(33434,33437,34850,34855,34864,34865,34866,34867,34868,34869,
          36864,36867,36868,36880,36881,36882,37377,37378,37379,37380,
          37381,37382,37383,37384,37385,37386,37520,37521,37522,40960,
          41483,41486,41487,41488,41493,41495,41728,41729,41985,41986,
          41987,41988,41989,41990,41991,41992,41993,41994,41996,
          42032,42034,42035,42036,42080,42240)

def fields(path,gps=False):
 def extract(e):
  root={k:e[k] for k in ROOT if k in e}
  ex=e.get_ifd(34665)
  data={k:ex.get(k,e.get(k)) for k in EXPOSURE if k in ex or k in e}
  try:geo={k:v for k,v in e.get_ifd(34853).items() if 0<=k<=31} if gps else {}
  except Exception:geo={}
  return root,data,geo
 # TIFF-based camera files often contain several IFDs but no Pillow decoder.
 with path.open('rb') as fp:
  if fp.read(4) in (b'II*\0',b'MM\0*'):
   fp.seek(0);e=Image.Exif();e.load_from_fp(fp)
   return extract(e)
 with Image.open(path) as im:return extract(im.getexif())

def capture_exif(path,wide=False,gps=False):
 root,data,geo=fields(path,gps)
 if not (root or data or geo):return b''
 out=Image.Exif();out.endian='<'
 out.update(root);out[274]=1;out[305]='Luma'
 out[34665]={**data,40961:65535 if wide else 1}
 if geo:out[34853]=geo
 try:
  buf=out.tobytes()
  if len(buf)<65500:return buf
 except Exception:pass
 # Some camera vendors use nonstandard field types. Keep unrelated fields.
 fixed=Image.Exif();fixed.endian='<';fixed[274]=1;fixed[305]='Luma'
 for group in (34665,34853,None):
  for key,value in (out.get(group,{}) if group else root).items():
   dest=fixed.setdefault(group,{}) if group else fixed
   dest[key]=value
   try:
    if len(fixed.tobytes())>=65500:del dest[key]
   except Exception:del dest[key]
 return fixed.tobytes()

def png(path,exif):
 # Insert eXIf before IDAT. Bound memory even on a large 16 bit print.
 if not exif:return
 tmp=path.with_suffix('.metadata')
 try:
  with path.open('rb') as src,tmp.open('wb') as dst:
   dst.write(src.read(8))
   while True:
    header=src.read(8)
    length,kind=struct.unpack('>I4s',header)
    if kind==b'eXIf':
     src.seek(length+4,1);continue
    dst.write(header);left=length+4
    while left:
     chunk=src.read(min(1048576,left))
     if not chunk:raise ValueError('PNG 读回失败')
     dst.write(chunk);left-=len(chunk)
    if kind==b'IHDR':
     data=b'eXIf'+exif[6:]
     dst.write(struct.pack('>I',len(data)-4)+data+struct.pack('>I',zlib.crc32(data)))
    if kind==b'IEND':break
  os.replace(tmp,path)
 finally:tmp.unlink(missing_ok=True)

def tiff(path,exif):
 # Our TIFF writer emits classic little-endian single-page images. Reuse
 # its strip offsets, ICC and sample format verbatim. Append one sorted IFD
 # and its new EXIF/GPS payload, then switch the header pointer last.
 if not exif:return
 e=Image.Exif();e.load(exif);e.endian='<'
 with path.open('r+b') as fp:
  if fp.read(4)!=b'II*\0':raise ValueError('非标准 TIFF 容器')
  fp.seek(struct.unpack('<I',fp.read(4))[0])
  entries={}
  for _ in range(struct.unpack('<H',fp.read(2))[0]):
   row=fp.read(12);tag=struct.unpack_from('<H',row)[0]
   if tag in (270,305) and tag in e:del e[tag]
   if tag not in e:entries[tag]=row
  start=fp.seek(0,2)
  if start%2:fp.write(b'\0');start+=1
  body=e.tobytes(offset=start+12*len(entries))[14:]
  n=struct.unpack_from('<H',body)[0]
  for i in range(n):
   row=body[2+12*i:14+12*i];entries[struct.unpack_from('<H',row)[0]]=row
  fp.write(struct.pack('<H',len(entries)))
  for k in sorted(entries):fp.write(entries[k])
  fp.write(body[2+12*n:])
  fp.seek(4);fp.write(struct.pack('<I',start))
