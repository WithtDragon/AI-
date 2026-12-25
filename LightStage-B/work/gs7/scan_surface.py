"""Multi-view estimates for this bottle.
Estimated residual radii and diffuse appearance use only the training split.
Never sample the scene behind a clear body as opacity or print.
"""
from measure import *
import edgefit
from scipy.ndimage import gaussian_filter,gaussian_filter1d
outdir=root/'studio'
sh,pos,hold=init('fit5.json')
ids=sorted(i for i in pos if i not in hold)
def lim(q):return np.clip(q,0,1)
def smoothstep(q):q=lim(q);return q*q*(3.-2*q)
def limb():
    samples=[]
    for i in ids:
        p=pos[i]
        img=edgefit.data(imload(i))
        jac,d,w,k=edgefit.edge(img,p,sh,5.)
        z,a,b,t=edgefit.landmarks(sh)
        n=len(z)
        C=ctr(p)
        aim=np.arctan2(C[1]/b,C[0]/a)
        delta=np.arccos(1/np.hypot(C[0]/a,C[1]/b))
        # Tangent positions on the ellipse before local deformation.
        for side in range(2):
            theta=aim+(-1 if side==0 else 1)*delta+np.pi*.5
            distance=d[side*n:(side+1)*n].astype(float)
            scale=np.linalg.norm(jac[side*n:(side+1)*n,7:9],axis=-1)
            scale=np.where(t==0,scale,p[3])
            w0=w[side*n:(side+1)*n]
            dr=distance/np.maximum(scale,32.)
            samples.append(np.column_stack([theta,z,dr,w0,t]))
    rows=np.array(samples)
    body=rows[:,rows[0,:,4]==0,:]
    z=body[0,:,1]
    theta=body[:,0,0]
    w=body[:,:,3]**1.5
    values=np.clip(body[:,:,2],-.033,.033)
    # Suppress translation and pose drift per silhouette. Keep slowly changing form.
    x=np.stack([np.ones(len(z)),(z-z.mean())/np.ptp(z)],1)
    f=np.zeros_like(values)
    for k in range(len(theta)):
        a=np.linalg.solve((x.T*w[k])@x+.10*np.eye(2),(x.T*w[k])@values[k])
        f[k]=values[k]-x@a
    # Balance over-represented poses before fitting a periodic surface in (theta,z).
    binid=np.floor(np.mod(theta,2*np.pi)*36/np.pi).astype(int)
    wt=w/(1+np.bincount(binid)[binid,None])**.67
    out=np.zeros((len(z),192),float);support=out.copy()
    for j,tgt in enumerate(((np.arange(192)+.5)/192-.5)*2*np.pi):
        dtheta=np.angle(np.exp(1j*(theta-tgt)))
        wk=wt*np.exp(-.5*(dtheta[:,None]/.138)**2)
        r=0.
        for _ in range(3):
            gain=wk/(1+((f-r)/.010)**2)
            r=(gain*f).sum(0)/(gain.sum(0)+.43)
        out[:,j]=r
        support[:,j]=wk.sum(0)
    out=gaussian_filter(out,(1.02,.6),mode=('nearest','wrap'))
    out=np.clip(out*.69,-.008,.008)
    top=rows[:,rows[0,:,4]==1,:]
    slip=np.array([np.average(top[:,j,2],weights=top[:,j,3]+1.e-6) for j in range(top.shape[1])])
    dz,da=np.gradient(out,z,2*np.pi/out.shape[1])
    data=dict(z=z,displacement=out,stats=dict(count=len(ids),pixels=int(np.sum(w>.3)),support=np.percentile(support,[10,50,90]),dr=np.percentile(out,[.5,50,99.5]),
          dz=np.percentile(dz,[.5,50,99.5]),da=np.percentile(da,[.5,50,99.5]),collar_z=top[0,:,1],collar_delta=slip))
    writej(outdir/'shell-fit.json',data)
    print('SHAPE',data['stats'])
    tex=np.stack([da/.102+.5,dz/.082+.5,out/.020+.5],-1)
    cv.imwrite(str(outdir/'slope.png'),np.uint8(lim(tex[:,:,::-1])*255+.5))
def atlas():
    W,H=512,330
    u,z=np.meshgrid(((np.arange(W)+.5)/W-.5)*np.pi*2,5.10-2.1*(np.arange(H)+.5)/H)
    # Slight taper on collar, steps at the sprayer sleeve.
    radius=np.interp(z,[3.,3.03,3.085,3.1,3.129,3.945,3.962,3.97,4.272,4.293,4.302,5.10],
        [.410,.415,.450,.530,.538,.524,.516,.417,.417,.411,.355,.355])
    xyz=np.stack([np.sin(u)*radius,-np.cos(u)*radius,z],2)
    normal=np.stack([np.sin(u),-np.cos(u),np.zeros_like(u)],2)
    A=np.zeros((H,W,3),float);D=np.zeros((H,W),float)
    fine=np.zeros_like(D);den=np.zeros_like(D)
    usage=[]
    # Sparse view sampling balances angular coverage and limits blur in the input.
    acc=np.zeros(60);candidates=[]
    for i in ids:
        p=pos[i]
        a,e=degrees(p)
        k=int((a%360)//6.);acc[k]+=1
        candidates.append((i,k))
    for i,k in candidates:
        p=pos[i]
        a,e=degrees(p);eye=ctr(p)
        v=eye-xyz
        ndv=(normal*v).sum(-1)/np.linalg.norm(v,axis=-1)
        uv=proj(xyz,p).astype(np.float32)
        vis=smoothstep((ndv-.36)/.50)*(uv[:,:,1]>2)
        rgb=cv.remap(imload(i),uv,None,cv.INTER_CUBIC).astype('float32')[:,:,::-1]
        R,G,B=np.moveaxis(rgb,2,0)
        y=.58*G+.42*B
        # Reject silhouette bleed, background, speculars, and silhouettes reflecting a dark room.
        mask=vis*smoothstep((y-R-21)/32.)*smoothstep((y-46.)/48.)*(1.-smoothstep((R-115.)/65.))
        high=.5*(G+B)-cv.GaussianBlur(.5*(G+B),(0,0),3.75)
        energy=np.sum(mask*abs(high))/max(1.,np.sum(mask))
        s=np.clip((energy/3.55)**1.62,.32,1.68)
        quality=s/(2.8+acc[k])**.72
        if mask.sum()<1600: continue
        use=mask*quality
        A+=rgb*use[:,:,None];D+=use
        fine+=np.clip(high,-18.,18.)*use*s*s;den+=use*s*s
        usage.append([i,energy,s])
    # Fall back to adjacent measured bands near top/bottom rims. No texturing from background.
    fill=np.array([48.,156.,175.])
    measured=(A+fill*.13)/(D[:,:,None]+.13)
    base=gaussian_filter(measured,(.88,2.3,0),mode=('nearest','wrap','nearest'))
    band=np.mean(base,axis=1,keepdims=True)
    # Isolate phase-stable fine detail and vertical structure; avoid baking a particular light position.
    broad=gaussian_filter(base,(13.,26.,0),mode=('nearest','wrap','nearest'))
    ab=gaussian_filter(band,(16.,0,0),mode='nearest')
    correction=base-broad
    scene=band+.76*(ab.mean(0)-ab)+.60*(correction-correction.mean(1,keepdims=True))
    hf=gaussian_filter(fine/(den+.4),(.43,.48),mode=('nearest','wrap'))
    hd=scene+1.22*hf[:,:,None]
    rgb=np.clip(hd,0.,255.)
    rgb=np.where((z>5.006)[:,:,None],rgb[20:23].mean(0,keepdims=True),rgb)
    # Central tendency from real reference frames is needed when fitting relative/incident color.
    print('CAP',len(usage),np.round(np.percentile(D,[5,50,95]),2),np.round(np.percentile(rgb[45:-20].reshape(-1,3),[10,50,90],0),1))
    cv.imwrite(str(outdir/'pump.png'),np.uint8(rgb[:,:,::-1]+.5))
    writej(outdir/'pump-fit.json',dict(width=W,height=H,theta=[-np.pi,np.pi],z=[5.10,3.],input_views=usage,exclusions=sorted(hold),mean=np.mean(rgb[45:-20],axis=(0,1)),support=np.percentile(D,[5,50,95])))
if __name__=='__main__':
    if 'atlas' not in sys.argv:limb()
    if 'limb' not in sys.argv:atlas()
