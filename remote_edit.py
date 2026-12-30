"""Opt-in online image editing. No network activity occurs before explicit submission."""
import os,ctypes,base64,json,http.client,uuid,threading,io,ssl,socket
from pathlib import Path
from ctypes import wintypes
from photo import np,cv2,Image,ImageOps,ImageCms,SRGB,P3,convert,small,process,geometry,jpg
import hdr
MODELS={'openai':('gpt-image-2.5-sunburst','gpt-image-2.5-flare','gpt-image-2.6-sunburst','gpt-image-2.6-flare','gpt-image-1.5'),
        'google':('gemini-3.1-flash-image','gemini-3-pro-image','gemini-nano-banana-3')}
HOST={'openai':'api.openai.com','google':'generativelanguage.googleapis.com'}
ENV={'openai':'OPENAI_API_KEY','google':'GEMINI_API_KEY'}
VAULT=Path(os.environ['LOCALAPPDATA'])/'Luma'/'Connections'
class ServiceError(ValueError):pass
class Blob(ctypes.Structure):
 _fields_=[('size',wintypes.DWORD),('data',ctypes.c_void_p)]
def protect(data,read=False):
 raw=ctypes.create_string_buffer(data)
 src=Blob(len(data),ctypes.cast(raw,ctypes.c_void_p));dst=Blob()
 api=ctypes.windll.crypt32.CryptUnprotectData if read else ctypes.windll.crypt32.CryptProtectData
 if not api(ctypes.byref(src),None,None,None,None,1,ctypes.byref(dst)):raise ServiceError('Windows 无法访问此凭据，请重新保存密钥')
 try:return ctypes.string_at(dst.data,dst.size)
 finally:
  ctypes.memset(dst.data,0,dst.size);ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(dst.data))
def vault_file(service):
 if service not in MODELS:raise ServiceError('未知服务')
 return VAULT/(service+'.dat')
def configuration(q,emit):
 try:
  if q.get('service'):
   path=vault_file(q['service'])
   if q.get('remove'):path.unlink(missing_ok=True)
   else:
    value=q.get('key','').strip()
    if not value.isascii() or not (10<=len(value)<=4096) or any(ord(x)<33 or ord(x)>126 for x in value):raise ServiceError('请检查密钥格式')
    VAULT.mkdir(parents=True,exist_ok=True)
    t=path.with_suffix('.'+uuid.uuid4().hex)
    t.write_bytes(protect(value.encode()));os.replace(t,path)
  emit(connections={k:'saved' if vault_file(k).exists() else 'env' if os.environ.get(ENV[k]) else '' for k in MODELS},models=MODELS,updated=q.get('service'))
 except Exception as e:emit(connectionError=str(e) if isinstance(e,ValueError) else '无法更新密钥')
def credential(service):
 p=vault_file(service)
 if p.exists():return protect(p.read_bytes(),True).decode()
 return os.environ.get(ENV[service],'').strip()
def png(im):
 b=io.BytesIO();im.save(b,'PNG',compress_level=3);return b.getvalue()
def openai_payload(model,prompt,source,mask):
 if source is None:
  return '/v1/images/generations','application/json',json.dumps({'model':model,'prompt':prompt,'n':1}).encode()
 boundary=uuid.uuid4().hex
 entries=[]
 def add(name,value,filename=None):
  line=f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"'
  if filename:line+=f'; filename="{filename}"\r\nContent-Type: image/png'
  entries.append((line+'\r\n\r\n').encode()+value+b'\r\n')
 add('model',model.encode());add('prompt',prompt.encode())
 add('image[]',source,'source.png')
 if mask is not None:add('mask',mask,'mask.png')
 entries.append(f'--{boundary}--\r\n'.encode())
 return '/v1/images/edits','multipart/form-data; boundary='+boundary,b''.join(entries)
def google_image(data):
 if isinstance(data,dict):
  image=data.get('output_image')
  if isinstance(image,dict) and isinstance(image.get('data'),str):return image['data']
  if isinstance(data.get('data'),str) and (data.get('type')=='image' or str(data.get('mime_type','')).startswith('image/')):return data['data']
  for key in ('output_image','outputs','output','steps','content','parts','image','result'):
   value=google_image(data.get(key))
   if value:return value
 if isinstance(data,list):
  for entry in reversed(data):
   if isinstance(entry,dict) and 'input' in entry.get('type',''):continue
   value=google_image(entry)
   if value:return value
def request(service,model,key,prompt,source,mask,cancel,session):
 if service=='openai':
  url,content,body=openai_payload(model,prompt,source,mask)
  headers={'Authorization':'Bearer '+key,'Content-Type':content}
 else:
  url='/v1beta/interactions'
  inputs=[dict(type='text',text=prompt)]
  if source:inputs.append(dict(type='image',mime_type='image/png',data=base64.b64encode(source).decode()))
  body=json.dumps(dict(model=model,input=inputs,store=False)).encode()
  headers={'Content-Type':'application/json','x-goog-api-key':key,'Api-Revision':'2026-05-20'}
 if cancel.is_set():raise InterruptedError
 conn=http.client.HTTPSConnection(HOST[service],timeout=180,context=ssl.create_default_context())
 try:
  conn.connect()
  session.socket=conn.sock
  if cancel.is_set():raise InterruptedError
  conn.request('POST',url,body,headers);res=conn.getresponse()
  if res.status!=200:
   raise ServiceError({400:'请求不被接受，请检查模型、指令与图片规格',401:'密钥无效，请在设置中更新',403:'服务拒绝访问，请检查模型权限和地区',404:'当前模型不可用，请在设置中更换',429:'额度不足或请求过快，请检查服务账户'}.get(res.status,'服务请求失败')+' · HTTP '+str(res.status))
  parts=bytearray()
  while block:=res.read(256*1024):
   if cancel.is_set():raise InterruptedError
   parts.extend(block)
   if len(parts)>90*1024*1024:raise ServiceError('服务返回的图片过大')
  try:
   obj=json.loads(parts)
   encoded=obj['data'][0]['b64_json'] if service=='openai' else google_image(obj)
   if not encoded:raise KeyError
   payload=base64.b64decode(encoded,validate=True)
  except Exception:raise ServiceError('未收到可用的图片，服务可能未完成生成')
 except Exception:
  if cancel.is_set():raise InterruptedError
  raise
 finally:
  session.socket=None
  conn.close()
 with Image.open(io.BytesIO(payload)) as im:
  if im.format not in ('JPEG','WEBP','PNG') or im.width*im.height>42000000:raise ServiceError('返回图片格式不受支持或过大')
  rgb=ImageOps.exif_transpose(im).convert('RGB')
  if im.info.get('icc_profile'):
   try:rgb=ImageCms.profileToProfile(rgb,ImageCms.ImageCmsProfile(io.BytesIO(im.info['icc_profile'])),SRGB,outputMode='RGB')
   except Exception:pass
  return np.array(rgb)
def source_frame(q,paths,full,cached_scene,scene_mix):
 k=q['id'];d=q['d'];limit=min(2048,max(512,int(q.get('limit',1536))))
 import rawdev
 src=small(geometry(full(k),d,False),limit)
 src,d,aux=rawdev.prepare(src,k,d,hdr.maps(paths[k],k))
 scene=cached_scene(k,d)
 if scene is not None:src=scene_mix(src,scene,d)
 rgb=process(src,d)
 alpha=None
 if q['mode']=='mask':
  masks=d.get('masks',[]);i=int(q['mask'])
  if not 0<=i<len(masks) or masks[i].get('disabled'):raise ServiceError('请选择已启用的蒙版')
  m=masks[i];y=hdr.luminance(rgb).astype('float32')/65535.
  alpha=hdr.mask(m,y,aux,d,None,rgb)
  if m.get('touches'):
   b=dict(type='brush',soft=m.get('brushSoft',40),strokes=m['touches'])
   z=hdr.mask(b,y,aux,d,None)
   cov=hdr.mask({**b,'strokes':[{**s,'v':1} for s in m['touches']]},y,aux,d,None)
   alpha=alpha*(1-cov)+z
  alpha=np.clip(alpha*m.get('opacity',100)/100,0,1)
  if m.get('protect'):alpha*=hdr.smooth((1-y)/.32)
  if alpha.max()<.01:raise ServiceError('蒙版为空，请先绘制选区')
 rgb=hdr.finish(rgb,d,aux)[0]
 return (convert(rgb,P3,SRGB.tobytes())>>8).astype('uint8'),alpha

class Session:
 def __init__(self):self.current=None;self.socket=None
 def interrupt(self):
  sock=self.socket
  if sock is not None:
   try:sock.shutdown(socket.SHUT_RDWR)
   except OSError:pass
 def generate(self,q,paths,full,cached_scene,scene_mix,cancel,busy,emit):
  try:
   service=q['service'];model=q['model'];prompt=q['prompt'].strip()
   if not q.get('confirmed') or model not in MODELS.get(service,()) or q['mode'] not in ('text','edit','mask'):raise ServiceError('请检查服务配置并确认发送')
   if not prompt or len(prompt)>4000:raise ServiceError('请填写编辑指令')
   key=credential(service)
   if not key or not key.isascii() or any(ord(x)<33 or ord(x)>126 for x in key):raise ServiceError('请在设置中添加服务密钥')
   src=None;alpha=None;mask=None;source=None
   emit(cloudStatus='准备图像')
   if q['mode']!='text':
    src,alpha=source_frame(q,paths,full,cached_scene,scene_mix)
    source=png(Image.fromarray(src))
    if alpha is not None:
     if service!='openai':raise ServiceError('局部编辑需要 OpenAI')
     cut=Image.new('RGBA',(src.shape[1],src.shape[0]),'white')
     cut.putalpha(Image.fromarray(np.uint8(255*(1-alpha)+.5)));mask=png(cut)
   if cancel.is_set():raise InterruptedError
   emit(cloudStatus='等待服务返回图片')
   result=request(service,model,key,prompt,source,mask,cancel,self)
   if cancel.is_set():raise InterruptedError
   if alpha is not None:
    h,w=src.shape[:2]
    gen=np.asarray(ImageOps.fit(Image.fromarray(result),(w,h),method=Image.Resampling.LANCZOS))
    result=np.uint8(np.clip(src+(gen.astype('float32')-src)*alpha[:,:,None],0,255)+.5)
   token=uuid.uuid4().hex;img_id=q.get('id')
   name=paths[img_id].stem if src is not None else 'Luma'
   before=base64.b64encode(jpeg_preview(src)).decode() if src is not None else ''
   after=base64.b64encode(jpeg_preview(result)).decode()
   if cancel.is_set():raise InterruptedError
   self.current=(token,name,src,result)
   emit(cloudReady=token,before=before,after=after,size=[result.shape[1],result.shape[0]])
  except InterruptedError:emit(cloudError='已停止等待，已发出的请求可能仍计费')
  except ServiceError as e:emit(cloudError=str(e)[:120])
  except ValueError:emit(cloudError='图片或请求编码失败，请检查图片与密钥格式')
  except Exception:emit(cloudError='无法完成请求，请检查网络和模型可用性')
  finally:busy.release()
 def save(self,q,destination,unique,emit):
  if not self.current or q.get('token')!=self.current[0]:raise ServiceError('请重新生成图片')
  token,name,src,result=self.current
  amount=min(100,max(0,int(q['mix'])))/100
  if amount<1 and src is not None:
   src=np.asarray(ImageOps.fit(Image.fromarray(src),(result.shape[1],result.shape[0]),method=Image.Resampling.LANCZOS))
   result=cv2.addWeighted(src,1-amount,result,amount,0)
  destination.mkdir(exist_ok=True,parents=True)
  path=unique(destination,name+'-AI','.png')
  t=destination/('.'+uuid.uuid4().hex+'.part')
  try:
   Image.fromarray(result).save(t,format='PNG',icc_profile=SRGB.tobytes(),compress_level=4)
   t.rename(path)
  finally:t.unlink(missing_ok=True)
  self.current=None
  return path
def jpeg_preview(a):
 b=small(a,1440)
 ok,data=cv2.imencode('.jpg',b[:,:,::-1],[1,91])
 if not ok:raise ServiceError('预览编码失败')
 return data.tobytes()
