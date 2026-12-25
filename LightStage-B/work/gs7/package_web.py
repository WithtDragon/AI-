"""Local-only, single-file WebGL2 pack. The proof images never enter the orbit shader."""
from measure import *
import argparse,base64,gzip,hashlib,io,time
def b64(buf):
    return base64.b64encode(buf).decode('ascii')
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def export(run,dev=False):
    src=root/'experiments'/run
    folder=src/'web'
    folder.mkdir(exist_ok=True)
    started=time.time()
    ar=np.load(src/'field.npz')
    info=readj(src/'metrics.json')
    sh,P,H=init(info['arguments']['fit'])
    n=len(ar['xyz']); k=ar['angles']
    width=1024; h=(n+width-1)//width; slots=h*width
    body=dict(schema=1,N=n,H=h,W=width,knots=k.tolist(),train=len(info['frames']),steps=info['selected'],weights=digest(src/'field.npz'),refs=[])
    # Store each 3D covariance explicitly so the interactive and CUDA projection agree.
    pos=np.zeros((slots,4),np.float32);pos[:n,:3]=ar['xyz'];pos[:n,3:]=ar['alpha']
    R=Rotation.from_quat(ar['rot'][:,[1,2,3,0]]).as_matrix()
    B=R*ar['scales'][:,None,:]
    cov=B@B.transpose(0,2,1)
    cov0=np.zeros_like(pos);cov1=np.zeros((slots,2),np.float32)
    cov0[:n]=cov[:,[0,0,0,1],[0,1,2,1]]
    cov1[:n]=cov[:,[1,2],[2,2]]
    assert np.isfinite(pos).all() and np.isfinite(cov).all()
    del cov,R,B
    tab=ar['coef']
    # The uint8 interval retains over/undershoots on specular edges, without nonlinear tone mapping.
    q=np.zeros((len(k),slots,3),np.uint8)
    clipped=0
    for j in range(len(k)):
        v=tab[j].astype(np.float32)
        q[j,:n]=np.clip(np.round((v+.14)*(255./1.28)),0,255).astype(np.uint8)
        clipped+=np.count_nonzero((v<-.14)|(v>1.14))
    body['clipped']=clipped/tab.size
    print('N',n,'K',len(k),'clipped',body['clipped'],'t',time.time()-started,flush=True)
    # Each independent chunk is a GPU-native array. Compress repeated, unobserved colors
    # using a reversible subtraction between successive angular coefficients.
    for i in range(len(k)-1,0,-1):q[i]-=q[i-1]
    parts=[]
    for name,data in [('center',pos),('covA',cov0),('covB',cov1),('color',q)]:
        packed=gzip.compress(memoryview(data).cast('B'),compresslevel=1 if dev else 5,mtime=0)
        chunks=[]
        for a in range(0,len(packed),3*1024*1024):
            tag=name+str(len(chunks))
            chunks.append(tag)
            parts.append('<script type="application/octet-stream" id="'+tag+'">'+b64(packed[a:a+3*1024*1024])+'</script>')
        body[name]=dict(ids=chunks,len=len(packed),bytes=data.nbytes)
        print(name,round(len(packed)/1e6,2),'MB',round(time.time()-started,1),'s',flush=True)
    # Calibrated camera and only the real half of each comparison. No pre-rendered orbit.
    for i in sorted(H):
        p=P[i]
        rgb=imload(i)
        mask=silhouette(p,sh)
        x,y,w0,h0=cv.boundingRect(mask)
        x0=max(0,x-30);y0=max(0,y-22)
        x1=min(rgb.shape[1],x+w0+30);y1=min(rgb.shape[0],y+h0+22)
        real=rgb[y0:y1,x0:x1]
        ma=cv.GaussianBlur(mask[y0:y1,x0:x1],(7,7),1.34)
        bg=np.float32([.11,.097,.084])*255
        crop=np.round(bg+(real.astype(np.float32)-bg)*(ma[:,:,None].astype(np.float32)/255)).clip(0,255).astype(np.uint8)
        success,buf=cv.imencode('.png',crop,[cv.IMWRITE_PNG_COMPRESSION,5])
        assert success
        R,t=camera(p)
        az,el=degrees(p)
        body['refs'].append(dict(id=i,w=x1-x0,h=y1-y0,cx=360-x0,cy=640-y0,f=p[0],r=R.tolist(),t=t.tolist(),az=az,el=el))
        parts.append('<script type="application/octet-stream" id="proof'+str(i)+'">'+b64(buf)+'</script>')
    (folder/'assets.tmp').write_text('\n'.join(parts),encoding='ascii')
    (folder/'assets.tmp').replace(folder/'assets.txt')
    writej(folder/'config.json',body)
    print('Done',round(time.time()-started,2))
def build(run,dest):
    folder=root/'experiments'/run/'web'
    cfg=readj(folder/'config.json')
    assert cfg['weights']==digest(folder.parent/'field.npz'),'stale field'
    html=(root/'viewer.html').read_text(encoding='utf8')
    html=html.replace('/*__CONFIG__*/',json.dumps(cfg,ensure_ascii=False,separators=(',',':')))
    for js in ['splat.js','view.js']:
        html=html.replace('/*__'+js+'__*/',(root/js).read_text(encoding='utf8'))
    a,b=html.split('<!--__ASSETS__-->')
    dest.parent.mkdir(exist_ok=True,parents=True)
    import shutil
    tmp=dest.with_suffix('.partial')
    with tmp.open('wb') as f,(folder/'assets.txt').open('rb') as src:
        f.write(a.encode('utf8'))
        shutil.copyfileobj(src,f,4*1024**2)
        f.write(b.encode('utf8'))
    tmp.replace(dest)
    print('web',dest,round(dest.stat().st_size/1e6,2),'MB')
if __name__=='__main__':
    pa=argparse.ArgumentParser()
    pa.add_argument('--run',default='fidelity')
    pa.add_argument('--name',default='LightStage_360.html')
    pa.add_argument('--dev',action='store_true')
    pa.add_argument('--assets',action='store_true')
    pa.add_argument('--build',action='store_true')
    args=pa.parse_args()
    if args.assets or not args.build:export(args.run,args.dev)
    if args.build:build(args.run,(root/'previews' if args.dev else out)/args.name)
