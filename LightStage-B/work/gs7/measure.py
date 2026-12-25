from geometry import *
def init(name):
    data=readj(root/name)
    return np.array(data['shape']),{int(i):np.array(p) for i,p in data['pose'].items()},set(data['holdout'])
def imload(i):return read(i,'chair') if i<2000 else read(i-2000,'frames')
def unwrap(sh,p,img,theta=(-90,90),zspan=(-5,3),hw=(752,352)):
    a=np.deg2rad(np.linspace(*theta,hw[1]))
    z=np.linspace(*zspan[::-1],hw[0])
    gx,gy=np.meshgrid(a,z)
    xyz=np.stack([np.sin(gx)*sh[0],-np.cos(gx)*sh[1],gy],-1)
    uv=proj(xyz,p)
    res=cv.remap(img,uv.astype(np.float32),None,cv.INTER_LINEAR)
    v=ctr(p)-xyz
    n=np.stack([np.sin(gx)/sh[0],-np.cos(gx)/sh[1]],-1)
    incidence=(v[...,:2]*n).sum(-1)/np.linalg.norm(n,axis=-1)/np.linalg.norm(v,axis=-1)
    res[incidence<.10]=(27,27,27)
    return res
def viz(sh,params,hold,keys,theta,zspan,hw,name):
    ims=[]
    for i in keys:
        p=params[i]
        result=unwrap(sh,p,imload(i),theta,zspan,hw)
        cv.putText(result,f'{i} {degrees(p)[0]:.1f}',(3,hw[0]-7),0,.47,(235,173,45),1,cv.LINE_AA)
        ims.append(result)
    cv.imwrite(str(root/name),np.hstack(ims),[cv.IMWRITE_JPEG_QUALITY,95])
if __name__=='__main__':
    sh,params,hold=init(sys.argv[1] if len(sys.argv)>1 else 'fit1.json')
    viz(sh,params,hold,[0,36,54,1110,1140,1173,1200,1227,1236],(-45,45),(-4.6,2.0),(567,147),'unf.jpg')
    viz(sh,params,hold,[264,330,402,444,480,516,552,606,660],(114,234),(-4.6,2.0),(600,188),'unb.jpg')
