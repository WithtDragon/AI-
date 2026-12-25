"""Real 3D Gaussian parameterization and CUDA splat rendering, for research use."""
from measure import *
import math, time, random, argparse
import torch
from torch.nn import functional as F
from plyfile import PlyData,PlyElement
from scipy.spatial.transform import Rotation
sys.path.insert(0,str(work/'TransparentGS'/'submodules'/'diff-gaussian-rasterization'))
from diff_gaussian_rasterization import GaussianRasterizationSettings,GaussianRasterizer
torch.set_num_threads(3)
torch.set_float32_matmul_precision('high')
C0=.28209479177387814
def C(a):return torch.as_tensor(a,device='cuda',dtype=torch.float32)
def normalize(x):return x/np.maximum(1.e-10,np.linalg.norm(x,axis=-1,keepdims=True))
def samples(sh,pitch=.018,seed=374):
    # Distribute anisotropic 3D Gaussians over measured cross sections. No triangles at inference.
    pr=makeprofile(sh)
    pr=np.vstack([[-5,.0,.0],pr,[5,0.,0.]])
    rng=np.random.default_rng(seed)
    points=[];normals=[];rotations=[];scales=[]
    for k,(a,b) in enumerate(zip(pr,pr[1:])):
        dl=b-a; L=np.sqrt(dl[0]**2+(dl[1]**2+dl[2]**2)/2.)
        ds=pitch* (1.22 if k in (0,len(pr)-2) else 1.)
        n=max(1,round(L/ds))
        for j in range(n):
            z,rx,ry=a+(j+.5)/n*dl
            m=max(5,int(round(np.pi*(rx+ry)/ds)))
            t=(np.arange(m)+rng.random()+rng.uniform(-.088,.088,m))*2.*np.pi/m
            u,v=np.sin(t),-np.cos(t)
            zz,xx,yy=(a[:,None]+(j+.5+rng.uniform(-.09,.09,m))/n*dl[:,None])
            xyz=np.stack([xx*u,yy*v,zz],1)
            tx=normalize(np.stack([-xx*v,yy*u,np.zeros_like(u)],1))
            along=np.stack([dl[1]*u,dl[2]*v,np.full(m,dl[0])],1)
            no=normalize(np.cross(tx,along))
            ty=np.cross(no,tx)
            rotation=Rotation.from_matrix(np.stack([tx,ty,no],2)).as_quat()[:,[3,0,1,2]]
            area=2*np.pi/m*np.sqrt((v*rx)**2+(u*ry)**2)
            sz=np.stack([area*.71,np.full(m,L/n*.71),np.full(m,ds*.181)],1)
            points.append(xyz);normals.append(no);rotations.append(rotation);scales.append(sz)
    return {k:C(np.concatenate(v).astype('float32')).contiguous() for k,v in [('xyz',points),('normal',normals),('rot',rotations),('scales',scales)]}
def pose_for(az=0.,elev=16.,distance=15.,f=1460.,cx=360.,cy=640.):
    # Camera orbits an upright, stationary bottle with a fixed level axis
    return np.array([f,cx,cy,f/distance,az,elev,0.])
class View:
    def __init__(self,p,w=720,h=1280,cx=360.,cy=640.,name='',bg=None):
        self.p=np.array(p); self.w=w;self.h=h;self.name=name;self.f=p[0];self.cx=cx;self.cy=cy
        R,T=camera(self.p)
        self.pos=C(-R.T@T)
        self.r=C(R);self.t=C(T)
        self.phi,self.el=degrees(self.p)
        self.rays=C(np.array([np.sin(np.deg2rad(self.phi)),np.cos(np.deg2rad(self.phi))]))
        self.fov=[.5*w/self.f,.5*h/self.f]
        mat=np.eye(4);mat[:3,:3]=R;mat[:3,3]=T
        proj=np.zeros((4,4))
        n,far=.10,256.
        proj[0,0]=2*self.f/w;proj[1,1]=2*self.f/h
        proj[0,2]=(2*cx+1)/w-1.;proj[1,2]=(2*cy+1)/h-1.
        proj[2,2]=far/(far-n);proj[2,3]=-n*far/(far-n);proj[3,2]=1.
        self.w2c=C(mat.T.copy()); self.proj=C((proj@mat).T.copy())
        self.bg=C([.084,.097,.11]) if bg is None else bg
    def raster(self,degree=3,bg=None,boost=1.):
        return GaussianRasterizer(GaussianRasterizationSettings(image_height=self.h,image_width=self.w,
            tanfovx=self.fov[0],tanfovy=self.fov[1],bg=self.bg if bg is None else bg,scale_modifier=boost,
            viewmatrix=self.w2c,projmatrix=self.proj,sh_degree=degree,campos=self.pos,prefiltered=False,debug=False))
    def gt(self):
        return self.pix[:3].float()/255.,self.pix[3:4].float()/255.
    def target(self):
        x,a=self.gt();return x*a+self.bg[:,None,None]*(1-a)
def makeview(i,p,sh,scale=1.):
    im=imload(i)
    m=silhouette(p,sh)
    x,y,w,h=cv.boundingRect(m)
    x0=max(0,x-30);y0=max(0,y-22)
    x1=min(im.shape[1],x+w+30);y1=min(im.shape[0],y+h+22)
    size=(round((x1-x0)*scale),round((y1-y0)*scale))
    scale=size[1]/(y1-y0)
    # All ground-truth crops are real video pixels at their native scale
    rgb=np.ascontiguousarray(im[y0:y1,x0:x1,::-1])
    ma=m[y0:y1,x0:x1]
    if scale!=1:
        rgb=cv.resize(rgb,size,interpolation=cv.INTER_AREA)
        ma=cv.resize(ma,size,interpolation=cv.INTER_AREA)
    gray=cv.cvtColor(rgb,cv.COLOR_RGB2GRAY)
    intensity=cv.Laplacian(gray,cv.CV_32F)
    sharp=np.mean(np.minimum(abs(intensity)[ma>200],30))
    labels=cv.erode(ma,np.ones((13,13),np.uint8))
    alpha=cv.GaussianBlur(ma,(7,7),1.34)
    view=View(p*np.array([scale,1,1,scale,1,1,1]),*size,(360.-x0)*scale,(640.-y0)*scale,i)
    # camera() needs the original optical principal point for its extrinsics
    if scale!=1.:raise AssertionError('native size required')
    data=np.dstack([rgb,alpha,labels])
    view.pix=torch.from_numpy(data.transpose(2,0,1).copy()).cuda()
    view.sharp=float(sharp)
    view.orig=(x0,y0)
    return view
def draw(m,V,rgb=None,degree=3,bg=None,boost=1.):
    raster=V.raster(degree,bg,boost)
    return raster(means3D=m['xyz'],means2D=torch.zeros_like(m['xyz']),opacities=m['alpha'],
                  scales=m['scales'],rotations=m['rot'],shs=m['sh'] if rgb is None else None,
                  colors_precomp=None if rgb is None else rgb.contiguous())[0]
def splat_save(path,m):
    fields=['x','y','z','nx','ny','nz']+[f'f_dc_{i}' for i in range(3)]+[f'f_rest_{i}' for i in range(45)]+['opacity']+[f'scale_{i}' for i in range(3)]+[f'rot_{i}' for i in range(4)]
    sh=m['sh']
    a=torch.cat([m['xyz'],m['normal'],sh[:,0],sh[:,1:].transpose(1,2).reshape(-1,45),torch.logit(m['alpha'].clamp(.00001,.99999)),m['scales'].log(),m['rot']],1).detach().cpu().numpy().astype('<f4')
    assert np.isfinite(a).all()
    arr=np.ascontiguousarray(a).view(np.dtype([(k,'<f4') for k in fields])).reshape(-1)
    t=path.with_suffix('.part')
    PlyData([PlyElement.describe(arr,'vertex')],byte_order='<').write(str(t));t.replace(path)
def splat_load(path):
    d=PlyData.read(str(path))['vertex'].data
    def take(keys):return C(np.stack([d[k] for k in keys],1).copy()).contiguous()
    def group(n,m):return take([n+'_'+str(j) for j in range(m)])
    sh=torch.cat([group('f_dc',3)[:,None],group('f_rest',45).reshape(-1,3,15).transpose(1,2)],1).contiguous()
    return dict(xyz=take('xyz'),normal=take(['nx','ny','nz']),alpha=take(['opacity']).sigmoid(),scales=group('scale',3).exp(),rot=group('rot',4),sh=sh)
def photo(path,x):
    a=x.detach().clamp(0,1).mul(255).round().byte().permute(1,2,0).contiguous().cpu().numpy()
    cv.imwrite(str(path),a[:,:,::-1])
def inputs(fit='fit3.json',skip=1):
    sh,P,hold=init(fit)
    # Guard chair occlusion and weak overlapping views. Treat the two recordings separately.
    blocked=set([i for i in P if 1182<=i<=1191 or 978<=i<1002] + [2036,2039,2042,2561])
    if readj(root/fit).get("screened",False):blocked=set()
    tr=[];te=[]
    for n,(i,p) in enumerate(sorted(P.items())):
        if i in blocked:continue
        if i in hold:te.append(makeview(i,p,sh))
        elif n%skip==0 or i in (0,1227,2543,2000,480,552):tr.append(makeview(i,p,sh))
    return sh,tr,te
@torch.no_grad()
def initialize(m,vs):
    x=m['xyz'];norm=m['normal']
    accum=torch.zeros_like(x);ws=torch.zeros_like(x[:,:1])
    for j,v in enumerate(vs):
        q=x@v.r.T+v.t
        uv=q[:,:2]/q[:,2:]*v.f+C([v.cx,v.cy])
        grid=(uv/C([v.w-1,v.h-1])*2.-1.).view(1,1,-1,2)
        pix=F.grid_sample(v.pix[None].float()/255,grid,align_corners=True)[0,:,0].T
        cosine=(F.normalize(v.pos-x,dim=1)*norm).sum(1,keepdim=True)
        weight=cosine.relu()**4 * (pix[:,3:4]**4)*(.12+.88*pix[:,4:5])
        weight*=float(np.clip(v.sharp/4.,.5,1.6))
        accum+=weight*pix[:,:3];ws+=weight
    cover=C([.23,.55,.56])
    color=torch.where(ws>.00001,accum/ws.clamp_min(.00001),cover)
    print('visibility',float((ws>.00001).float().mean()))
    sh=torch.zeros((len(x),16,3),device='cuda')
    sh[:,0]=(color-.5)/C0
    m['sh']=sh
    m['alpha']=torch.full_like(ws,.902)
    return m
def view_std(az,elev=15.,h=1096,w=664):
    return View(pose_for(az,elev,16.,h*1.385),w,h,w/2,h*.531)
def showrow(m,fn,angles=(-35,6,78,147,190,259),color=None,h=824,w=256):
    ims=[]
    for a in angles:
        v=view_std(a,17.,h,w)
        x=draw(m,v,None if color is None else color(v))
        ims.append(x)
    photo(fn,torch.cat(ims,2))
def evaluate(m,te,fn=None,color=None):
    records=[]
    with torch.no_grad():
        for v in te:
            im=draw(m,v,None if color is None else color(v)).clamp(0,1)
            ref=v.gt()[0];ms=v.pix[4:5].float()/255
            mse=((im-ref).square()*ms).sum()/(3*ms.sum().clamp_min(10))
            mae=((im-ref).abs()*ms).sum()/(3*ms.sum().clamp_min(10))
            records.append(dict(frame=int(v.name),az=float(v.phi),el=float(v.el),psnr=-10*math.log10(float(mse)),mae=float(mae)))
            if fn is not None:photo(fn/f'check-{v.name}.png',torch.cat([v.target(),im],2))
    return records
if __name__=='__main__':
    m=samples(default_shape(),.035)
    sh,tr,te=inputs(skip=16)
    print(len(m['xyz']),len(tr),len(te))
    initialize(m,tr)
    showrow(m,root/'initial-gs.png')
    a=draw(m,te[0])
    print(a.shape,torch.isfinite(a).all(),torch.cuda.mem_get_info())
