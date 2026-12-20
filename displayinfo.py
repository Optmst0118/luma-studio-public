import ctypes as c,struct
def outputs():
 u=c.windll.user32;nc=c.c_uint();nm=c.c_uint()
 if u.GetDisplayConfigBufferSizes(2,c.byref(nc),c.byref(nm)):return []
 ps=c.create_string_buffer(nc.value*72);ms=c.create_string_buffer(nm.value*64)
 if u.QueryDisplayConfig(2,c.byref(nc),ps,c.byref(nm),ms,None):return []
 def query(key,sz,t):
  b=c.create_string_buffer(sz);b[:20]=struct.pack('<II',key,sz)+t
  if not u.DisplayConfigGetDeviceInfo(b):return b.raw[20:]
 r=[]
 for i in range(nc.value):
  t=ps.raw[i*72+20:i*72+32]
  info=query(15,36,t);legacy=query(9,32,t);name=query(2,420,t);white=query(11,24,t)
  if info:
   flags,enc,bits,mode=struct.unpack('<4I',info)
   enabled=mode==2;capable=bool(flags&16) or enabled
  elif legacy:
   flags,enc,bits=struct.unpack('<3I',legacy)
   capable=bool(flags&1);enabled=bool(flags&2)
  else:continue
  r.append(dict(monitor=name[16:144].decode('utf-16le').rstrip(chr(0)) if name else '',enabled=enabled,capable=capable,bits=bits,flags=flags,mode=mode if info else -1,white=round(int.from_bytes(white,'little')*.08) if white else 0))
 return r
if __name__=='__main__':print(outputs())
