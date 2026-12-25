"""Subpixel label registration. Uses only observed repeatable printed features and a shared surface."""
from measure import *
from edgefit import linearize
from scipy.ndimage import gaussian_filter1d
w,h=276,720
def getUV(i,p,az,sh):
    a=np.linspace(-1.37,1.37,w)+az
    z=np.linspace(2.3,-4.67,h)
    gx,gy=np.meshgrid(a,z)
    xyz=np.stack([np.sin(gx)*sh[0],-np.cos(gx)*sh[1],gy],-1)
    uv=proj(xyz,p).astype('float32')
    sample=cv.remap(imload(i),uv,None,cv.INTER_LINEAR)
    vn=ctr(p)-xyz;vn=vn/np.linalg.norm(vn,axis=2,keepdims=True)
    co=vn[:,:,0]*np.sin(gx)-vn[:,:,1]*np.cos(gx)
    lum=cv.cvtColor(sample,cv.COLOR_BGR2GRAY).astype('float32')
    detail=lum-cv.GaussianBlur(lum,(0,0),3.5)
    detail=detail/np.sqrt(cv.GaussianBlur(detail**2,(0,0),8)+55)
    im=np.uint8(np.clip(124+detail*48,0,255)); im[co<0.10]=124
    return im,uv,co,xyz
def register(ref,src,mask):
    a,_,co,xyz=ref;b,uv,c1,_=src
    # NCC initial offset on the common printed area
    weights=np.float32((c1>.26)&(co>.52)&mask)
    if weights.sum()<4000:return None
    ridx=np.float32(a)-124.
    tidx=np.float32(b)-124.
    score=cv.matchTemplate(np.pad(tidx,((12,12),(28,28))),ridx,cv.TM_CCORR_NORMED,mask=weights)
    y,x=np.unravel_index(np.nanargmax(score),score.shape)
    base=np.array([x-28,y-12],np.float32)
    if score[y,x]<.08:return None
    pts=cv.goodFeaturesToTrack(a,260,.008,4,blockSize=5,mask=weights.astype('uint8'))
    if pts is None:return None
    pts=pts[:,0,:].copy()
    cand=pts+base
    options=dict(winSize=(25,25),maxLevel=1,criteria=(cv.TERM_CRITERIA_EPS|cv.TERM_CRITERIA_COUNT,22,.02),flags=cv.OPTFLOW_USE_INITIAL_FLOW)
    q,flag,err=cv.calcOpticalFlowPyrLK(a,b,pts,cand,**options)
    back,ok,_=cv.calcOpticalFlowPyrLK(b,a,q,pts.copy(),**options)
    good=(np.linalg.norm(back-pts,axis=-1)<1.0)&(flag.ravel()>0)&(ok.ravel()>0)&(np.linalg.norm(q-pts-base,axis=1)<16)&(err.ravel()<32)
    P=pts[good];Q=q[good]
    if len(P)<5:return None
    L=xyz[P[:,1].astype(int),P[:,0].astype(int)]
    U=cv.remap(uv,Q.reshape(-1,1,2),None,cv.INTER_LINEAR)[:,0]
    return L,U,score[y,x],base
def calibrate(p,sh,corr):
    L,U,score,base=corr
    uv,n,k,J=linearize(p,sh)
    def residual(x):
        pp=p.copy(); pp[1:]+=x
        e=(proj(L,pp)-U).ravel()
        d=anchors2(pp,sh)-uv
        loss=(d*n).sum(1)
        loss*=np.where(k==0,1.,.58)
        f=np.sqrt(np.clip(len(L)/100,.4,2.))*1.4
        return np.r_[e,loss*f*.50,x/[.75,1.,.15,1.5,.23,.07]]
    raw=proj(L,p)-U
    delta=least_squares(residual,np.zeros(6),loss='soft_l1',f_scale=1.6,max_nfev=15).x
    q=p.copy();q[1:]+=delta
    final=proj(L,q)-U
    dist=np.median(np.linalg.norm(final,axis=1))
    return delta,[len(L),score,*base,np.median(np.linalg.norm(raw,axis=1)),dist]
def anchors2(p,sh):
    from edgefit import anchors
    return anchors(p,sh,True)
def align():
    sh,params,held=init('fit2.json')
    labels=[(1227,0.),(480,np.pi)]
    ref=[getUV(i,params[i],a,sh) for i,a in labels]
    yy,xx=np.mgrid[:h,:w]
    mask=[(xx>64)&(xx<197)&(yy>31)&(yy<596), (xx>70)&(xx<210)&(yy>36)&(yy<660)]
    changes={}; report={}
    for i,p in sorted(params.items()):
        val=np.cos(np.deg2rad(degrees(p)[0]))
        j=int(val<0)
        if abs(val)<.34:continue
        src=getUV(i,p,labels[j][1],sh)
        corr=register(ref[j],src,mask[j])
        if not corr:continue
        delta,stat=calibrate(p,sh,corr)
        # Reject coincidences on the repetitive instructions.
        valid=stat[5]<3 and (stat[0]>10) and (stat[1]>.125) and abs(delta[3])<17
        report[i]=[valid*1,*stat,*delta.tolist()]
        if valid:changes[i]=delta
    groups=[(0,900),(903,981),(1002,1250),(2000,2042),(2540,2561)]
    for start,end in groups:
        ids=sorted(i for i in params if start<=i<=end)
        free=np.array([i for i in ids if i not in held])
        a=np.stack([changes.get(i,np.zeros(6)) for i in free])
        conf=np.array([1. if i in changes else .16 for i in free])
        b=gaussian_filter1d(a*conf[:,None],1.65,axis=0)/gaussian_filter1d(conf,1.65)[:,None]
        for i in ids:
            delta=np.array([np.interp(i,free,v) for v in b.T])
            if i in changes:delta=delta*.52+changes[i]*.48
            params[i][1:]+=delta
    writej(root/'label_report.json',report)
    writej(root/'fit3.json',dict(shape=sh,pose=params,holdout=sorted(held)))
    print('registered',len(changes),'from',len(params))
    R=np.array([report[i] for i in changes]);print('inlier median',np.median(R,axis=0))
    for i in [0,54,264,420,480,516,552,582,660,1080,1110,1140,1173,1200,1227,1236,2000,2540,2546]:
        print(i,np.round(report.get(i,[]),2))
    viz(sh,params,held,[0,36,2000,2540,1110,1140,1173,1200,1227,1236],(-45,45),(-4.6,2.),(512,130),'uf3.jpg')
    viz(sh,params,held,[264,330,402,444,480,516,552,606,660],(114,234),(-4.6,2.),(504,160),'ub3.jpg')
if __name__=='__main__': align()
