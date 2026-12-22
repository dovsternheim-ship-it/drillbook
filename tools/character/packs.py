import json,struct,gzip,numpy as np
import os
A=os.environ.get('CC0_ASSETS','assets').rstrip('/')+'/'
def pack(f):
    b=gzip.decompress(open(A+f,'rb').read()); n=struct.unpack('<I',b[4:8])[0]
    h=json.loads(b[8:8+n]); base=8+n; base=(base+3)//4*4 if True else base
    # payload = tail of the file
    end=max(a['offset']+a['length']*np.dtype(a['type'].replace('Array','').lower().replace('uint8clamped','uint8')).itemsize for a in h['arrays'])
    end=(end+3)//4*4
    base=len(b)-end if abs(len(b)-end-base)<8 else base
    out={}
    for a in h['arrays']:
        t=np.dtype(a['type'].replace('Array','').lower()); out[a['name']]=np.frombuffer(b,t,a['length'],base+a['offset']).copy()
    return h['meta'],out
