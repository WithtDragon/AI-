"""Refine extrinsics on the true object boundary, constrain pose changes using SfM.
The cross section is an approximation; absolute scale is unknown."""
from geometry import *
from scipy.ndimage import gaussian_filter1d
import time
def landmarks(sh):
    rx,ry,c,h,m,u,v,w=sh
    # the visible limbs of each section; interpolation only where the cylinder has constant diameter
    Z=[];a=[];b=[];typ=[]
    def group(z,r,t,kind):
        Z.extend(z);a.extend(np.broadcast_to(r,len(z)));b.extend(np.broadcast_to(t,len(z)));typ.extend([kind]*len(z))
    group(np.linspace(-4.74,h-.21,56),rx,ry,0)
    group(np.linspace(h+.16,m-.11,10),c-.003,c-.003,1)
    group(np.linspace(m+.04,u-.04,4),v,v,2)
    group(np.linspace(u+.04,4.92,9),w-.002,w-.002,3)
    return np.array(Z),np.array(a),np.array(b),np.array(typ)
def anchors(p,sh,bare=False):
    rx,ry,c,h,m,u,v,w=sh
    R,T=camera(p); C=-R.T@T
    z,a,b,k=landmarks(sh)
    vec=np.stack([C[0]/a,C[1]/b])
    an=np.arctan2(vec[1],vec[0]); delta=np.arccos(1/np.linalg.norm(vec,axis=0))
    t=np.r_[an-delta,an+delta] # left/right
    A=np.r_[a,a];B=np.r_[b,b]; K=np.r_[k,k]
    xx=A*np.cos(t); yy=B*np.sin(t)
    x=np.stack([xx,yy,np.tile(z,2)],1)
    n=np.stack([np.cos(t)/A,np.sin(t)/B,np.zeros(len(t))],1)
    pnt=[x]; norm=[n]; types=[K]
    def rim(z,rx,ry,sign,kind,ns,angle=1.26,rmin=0):
        start=np.arctan2(C[1]/ry,C[0]/rx)
        dt=np.linspace(-angle,angle,ns)
        dt=dt[abs(dt)>=rmin]
        t=start+dt+(np.pi if sign==1 else 0)
        pnt.append(np.stack([rx*np.cos(t),ry*np.sin(t),np.full(len(t),z)],1))
        norm.append(np.tile([0.,0.,sign],(len(t),1)))
        types.append(np.full(len(t),kind))
    rim(-4.984,rx-.059,ry-.059,-1,4,39,1.19)
    rim(h-.016,rx-.053,ry-.053,1,5,34,1.31,.68)
    rim(4.992,w-.023,w-.023,1,6,19,1.17)
    rim(m-.008,c-.026,c-.026,1,7,24,1.41,1.03)
    xyz=np.concatenate(pnt);N=np.concatenate(norm);K=np.concatenate(types)
    q=xyz@R.T+T
    uv=q[:,:2]*p[0]/q[:,2:]+pp
    if bare:return uv
    nn=N@R.T
    dn=nn[:,:2]-nn[:,2:]*q[:,:2]/q[:,2:]
    dn/=np.linalg.norm(dn,axis=1,keepdims=True)
    return uv,dn,K
def linearize(p,sh):
    uv,dn,K=anchors(p,sh)
    V=np.r_[p,sh]
    eps=np.array([.01,.01,.01,.0005,.005,.005,.002]+[.0001]*8)
    J=[]
    for i in range(len(V)):
        V[i]+=eps[i]
        uv1=anchors(V[:7],V[7:],True)
        V[i]-=eps[i]
        J.append(((uv1-uv)*dn).sum(axis=1)/eps[i])
    return uv,dn,K,np.stack(J,1)
def data(im):
    im=cv.GaussianBlur(im,(5,5),1.02)
    return im
def edge(im,p,sh,radius):
    uv,n,k,J=linearize(p,sh)
    # 1D analytic normal profiles, optimized in pixel space using robust ICP
    search=np.arange(-radius-4,radius+4.1,1,dtype=np.float32)
    grid=(uv[:,None]+n[:,None]*search[None,:,None]).astype('float32')
    s=cv.remap(im,grid,None,cv.INTER_LINEAR,borderMode=cv.BORDER_REPLICATE).astype(np.float32)
    inside=s[:,:-8]*.21+s[:,1:-7]*.32+s[:,2:-6]*.47
    outside=s[:,8:]*.21+s[:,7:-1]*.32+s[:,6:-2]*.47
    d=inside-outside
    fine=s[:,3:-5]-s[:,5:-3]
    dist=search[4:-4][None,:]
    diff=np.linalg.norm(d,axis=-1)*.32+np.linalg.norm(fine,axis=-1)*.8
    def cyan(s):
        return np.minimum(s[:,:,0]*.47+s[:,:,1]*.53-s[:,:,2],95)
    win=cyan(inside)-cyan(outside)
    reward=(.65*np.minimum(diff,86)+.74*np.clip(win,-40,55)+np.minimum(cyan(inside),50)*.13-np.maximum(15-cyan(inside),0)*.65)
    reward*=np.exp(-.38*(dist/np.maximum(3,radius*.82))**2)
    idx=np.argmax(reward,axis=1)
    sl=(np.arange(len(k)),idx)
    score=reward[sl]
    r=search[4:-4][idx]
    left=reward[np.arange(len(k)),np.maximum(idx-1,0)]
    right=reward[np.arange(len(k)),np.minimum(idx+1,reward.shape[1]-1)]
    adj=.5*(right-left)/np.maximum(.001,2*score-left-right)
    r+=np.clip(adj,-.5,.5)
    weights=np.clip((score-3)/30,0,1)**.78
    weights*=np.where(k==4,1.15,np.where(k==5,1.12,1))
    weights*=np.where(k==7,.42,1)
    weights*=np.where(k==6,.50,1)
    weights*=1/(1+(r/max(2.8,.82*radius))**2)
    weights*=np.all((uv>4)&(uv<[716,1276]),1)
    return J,r,weights,k
def solve(P0,sh0,images,fixed=False,passes=14,hold=None,offset=0,clength=None,loos=1.,group=None):
    ns=len(P0); P=P0.copy();sh=sh0.copy()
    sig=np.array([54,10,9,1.4,1.8,1.6,.75])*loos
    prior=np.r_[.051,.046,.026,.115,.08,.067,.026,.035]
    start=time.time()
    if hold is None:hold=np.zeros(ns,dtype=bool)
    if group is None:group=np.zeros(ns,dtype=int)
    for it in range(passes):
        radius=[34,30,26,23,20,18,16,14,13,12,11,10,9,8,7,7,6,6,5,5][min(it,19)]
        H=np.zeros((7*ns+8,)*2); b=np.zeros(H.shape[0])
        def priorrow(i,y,j,s,w):
            H[i,i]+=w;H[j,j]+=w;H[i,j]-=w;H[j,i]-=w;b[i]+=w*(s-y);b[j]-=w*(s-y)
        sigpix=max(3,radius*.59)
        deviations=[]
        # regularize near the SfM trajectory, allow slow drift on ambiguous sides
        for j,p in enumerate(P):
            J,r,w,k=edge(images[j],p,sh,radius)
            if not fixed:
                deviations.append([float(np.median(abs(r[(w>.18)&(k==g)]))) if np.any((w>.18)&(k==g)) else 100. for g in (0,4,1,6)])
            ids=np.r_[7*j:7*j+7,-8:0]
            JT=J.T*w
            if hold[j]:JT[7:]*=0;J[:,7:]*=0
            b[ids]+=JT@r
            H[np.ix_(ids,ids)]+=JT@J
            ind=ids[:7]
            strength=max(sigpix,6)**2/sig**2
            H[ind,ind]+=strength*1.035
            b[ind]+=strength*(P0[j]-p)
            if j and group[j]==group[j-1]:
                dst=np.array([.35,2.,2.,.36,.60,.45,.18])*loos
                for l in range(7):
                    priorrow(j*7+l,p[l]-P0[j,l],j*7+l-7,P[j-1,l]-P0[j-1,l],(max(4,sigpix*.76)/dst[l])**2)
        ii=np.arange(-8,0)
        strength=max(sigpix,8)**2*ns*.07/prior**2
        H[ii,ii]+=strength*1.01;b[ii]+=strength*(sh0-sh)
        if fixed:H[ii,ii]+=1.e15
        dx=np.linalg.solve(H,b)
        sh+=dx[-8:]*.85
        step=dx[:-8].reshape(-1,7)
        P+=.87*step
        if it%3==0 or it==passes-1:
            print(it,round(time.time()-start,1),'shape',np.round(sh,4),'med',np.round(np.median(deviations,axis=0),2) if deviations else '-','pose',np.round(np.median(P-P0,axis=0),2),flush=True)
    return P,sh
def build():
    ids,P,A=getinit('main',offset=-51.)
    ii,Q,B=getinit('end',offset=77.)
    # split validation before optimizing global shape. Shared pose solution uses all camera tracks.
    ids+=ii;P=np.concatenate([P,Q])
    hold=np.arange(len(ids))%10==4
    cl=np.array(ids)>990
    shp=default_shape()
    shp[3:6]=[2.91,4.,4.295]
    pics=[data(read(i)) for i in ids]
    X,sh=solve(P,shp,pics,passes=21,hold=hold,group=cl)
    writej(root/'fit1.json',dict(shape=sh,pose=dict(zip(ids,X)),initial=dict(zip(ids,P)),holdout=np.array(ids)[hold]))
    diag(list(zip(ids,X))[::10],'fit1.jpg',sh,cols=6,w=197)
if __name__=='__main__':build()
