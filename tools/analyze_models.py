"""Offline landmark extraction for the GLB heads.
Usage: python tools/analyze_models.py  (run from the tools/ folder) -> prints boundary loops + centre-line profile.
Result for the shipped models: watertight meshes, closed eyelids; region values in src/data/regions.js were read from this and from rendered grids.
Finds: open boundary loops (neck base + eye openings), nose tip, lip crease, chin, brow ridge, etc.
"""
import struct, json, numpy as np, sys, os
from collections import defaultdict

def load(path):
    d=open(path,'rb').read()
    clen,_=struct.unpack('<I4s',d[12:20]); j=json.loads(d[20:20+clen])
    off=20+clen; blen,_=struct.unpack('<I4s',d[off:off+8]); b=d[off+8:off+8+blen]
    p=j['meshes'][0]['primitives'][0]
    def acc(i):
        a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
        ct={5126:np.float32,5123:np.uint16,5125:np.uint32}[a['componentType']]
        n={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
        o=bv.get('byteOffset',0)+a.get('byteOffset',0)
        return np.frombuffer(b,dtype=ct,count=a['count']*n,offset=o).reshape(-1,n)
    return acc(p['attributes']['POSITION']),acc(p['indices']).reshape(-1,3)

def weld(P,T,tol=1e-5):
    key=np.round(P/tol).astype(np.int64)
    _,inv=np.unique(key,axis=0,return_inverse=True)
    return inv.reshape(-1),inv.reshape(-1)[T]

def boundary_loops(P,T):
    inv,Tw=weld(P,T)
    # positions of welded verts
    n=inv.max()+1; W=np.zeros((n,3)); W[inv]=P
    cnt=defaultdict(int)
    for a,b,c in Tw:
        for u,v in ((a,b),(b,c),(c,a)):
            cnt[(min(u,v),max(u,v))]+=1
    edges=[e for e,c in cnt.items() if c==1]
    adj=defaultdict(list)
    for u,v in edges: adj[u].append(v); adj[v].append(u)
    seen=set(); loops=[]
    for s in list(adj):
        if s in seen: continue
        loop=[s]; seen.add(s); cur=s; prev=None
        while True:
            nxt=[x for x in adj[cur] if x!=prev and x not in seen]
            if not nxt: break
            prev,cur=cur,nxt[0]; seen.add(cur); loop.append(cur)
        loops.append(W[loop])
    return loops

out={}
for name in ['male','female']:
    P,T=load(f'../public/models/{name}.glb')
    loops=boundary_loops(P,T)
    loops.sort(key=len,reverse=True)
    print('==',name,'loops',[len(l) for l in loops])
    L={}
    nose=P[P[:,2].argmax()]
    L['noseTip']=nose.tolist()
    eyes=[l for l in loops if len(l)>=8 and l[:,1].mean()>-0.2 and l[:,2].mean()>0.2]
    eyes=sorted(eyes,key=lambda l:l[:,0].mean())
    for side,l in zip(['eyeR','eyeL'],eyes[:2]):  # x<0 is character's right
        L[side]={'center':l.mean(0).tolist(),'min':l.min(0).tolist(),'max':l.max(0).tolist(),'loop':l[::max(1,len(l)//24)].tolist()}
        print(side,'center',l.mean(0).round(3),'w',(l[:,0].max()-l[:,0].min()).round(3),'h',(l[:,1].max()-l[:,1].min()).round(3),'n',len(l))
    # profile along x ~ 0 (front centre line)
    m=np.abs(P[:,0])<0.01
    prof=P[m]; prof=prof[prof[:,2]>0.0]
    order=np.argsort(prof[:,1]); prof=prof[order]
    # bin by y
    ys=np.linspace(-0.7,0.9,81); zs=[]
    for y0,y1 in zip(ys[:-1],ys[1:]):
        s=prof[(prof[:,1]>=y0)&(prof[:,1]<y1)]
        zs.append(s[:,2].max() if len(s) else np.nan)
    print('profile (y, z):')
    for y,z in zip(ys[:-1],zs): print(f'  {y:.2f} {z:.3f}')
    out[name]=L
    out[name]['bbox']=[P.min(0).tolist(),P.max(0).tolist()]
