"""Camera calibration for the flattened oval spray bottle. +Z is up. Optical camera is x-right/y-down."""
from base import *
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation
from scipy.interpolate import CubicSpline
pp=np.array([360.,640.])
def camera(p):
    # focal, center projected (x,y), px/per reference length, azimuth, pitch, roll
    f,x,y,s,a,e,r=p
    a,e,r=np.deg2rad((a,e,r))
    c,d=np.cos(a),np.sin(a)
    g,h=np.cos(e),np.sin(e)
    k,l=np.cos(r),np.sin(r)
    rot=np.array([[k,-l,0],[l,k,0],[0,0,1]]) @ np.array([[c,d,0],[d*h,-c*h,-g],[-d*g,c*g,-h]])
    return rot,np.array([x-360,y-640,f])/s
def ctr(p):
    r,t=camera(p)
    return -r.T@t
def degrees(p):
    x,y,z=ctr(p)
    return np.degrees([np.arctan2(x,-y),np.arctan2(z,np.hypot(x,y))])
def proj(xyz,p):
    R,t=camera(p)
    q=xyz@R.T+t
    return q[...,:2]*float(p[0])/q[...,2:]+pp
def getinit(tag='main',clip='chair',offset=-50,seq=0):
    res=readj(root/'experiments'/tag/'report.json')[str(seq)]
    ids=[int(Path(k).stem) for k in res['cameras']]
    ps=np.array([res['shot'][k] for k in res['cameras']])
    f=float(res['intrinsics'].split('params=[')[1].split(',')[0])
    Q=ps[:,:,:3];C=-(Q.transpose(0,2,1)@ps[:,:,3,None]).squeeze()
    box=readj(root/(clip+'_track.json'))
    ann=np.array([box[str(i)] for i in ids])
    def find(xy):
        def fun(p):
            q=np.einsum('bij,bj->bi',Q,p[None]-C)
            return (q[:,:2]/q[:,2:]*f+pp-xy).ravel()
        z=C+Q[:,2]*5
        val=least_squares(fun,z.mean(0),loss='soft_l1',f_scale=10,max_nfev=300)
        return val.x,fun(val.x).reshape(-1,2)
    bot,be=find(np.stack([ann[:,-1],ann[:,6]-49],1))
    top,te=find(np.stack([ann[:,0]+ann[:,2]/2,ann[:,1]+10],1))
    L=np.linalg.norm(top-bot)
    up=(top-bot)/L
    origin=bot+(top-bot)*.5
    b=C[0]-origin;b-=up*(up@b);b=-b/np.linalg.norm(b)
    a=np.cross(b,up); a/=np.linalg.norm(a)
    E=np.stack([a,b,up],axis=1)@Rotation.from_euler('z',-offset,degrees=True).as_matrix()
    EYE=Q@E
    t=(Q@(origin-C)[:,:,None]).squeeze()*10/L
    uv=t[:,:2]/t[:,2:]*f+pp
    az=np.unwrap(np.arctan2(-EYE[:,2,0],EYE[:,2,1]))
    el=np.arcsin(-EYE[:,2,2])
    ro=np.arctan2(EYE[:,0,2],-EYE[:,1,2])
    P=np.column_stack([np.full(len(ids),f),uv,f/t[:,2],np.rad2deg(az),np.rad2deg(el),np.rad2deg(ro)])
    return ids,P,dict(T=origin,E=E,L=L,f=f)
def makeprofile(shape=None):
    # radius-x, radius-y, pump outer radius, shoulder level, pump steps
    if shape is None:shape=default_shape()
    rx,ry,cap,h,mid,up,width,tip=shape
    ring=[]
    def insert(z,a,b=None):ring.append([z,a,a if b is None else b])
    for phi in np.linspace(-np.pi/2,0,7):
        inset=.11*(1-np.cos(phi))
        insert(-5+.11+.11*np.sin(phi),rx-inset,ry-inset)
    for phi in np.linspace(0,np.pi/2,7):
        inset=.092*(1-np.cos(phi))
        insert(h-.092+.092*np.sin(phi),rx-inset,ry-inset)
    insert(h+.018,cap*.86)
    insert(h+.06,cap*.84)
    insert(h+.072,cap-.012)
    insert(h+.09,cap)
    insert(mid-.024,cap-.006)
    insert(mid-.009,cap-.010)
    insert(mid,cap-.027)
    insert(mid+.008,width)
    insert(up-.02,width)
    insert(up-.005,width-.012)
    insert(up,tip)
    insert(4.96,tip-.003)
    insert(4.991,tip-.02)
    insert(5,tip-.04)
    return np.array(ring)
def default_shape():return np.array([1.13,.815,.55,2.74,3.93,4.26,.433,.385])
def rings(profile,nt=112):
    z,x,y=profile.T
    t=np.linspace(-np.pi,np.pi,nt,endpoint=False)
    return np.stack([x[:,None]*np.sin(t),-y[:,None]*np.cos(t),np.broadcast_to(z[:,None],(len(z),nt))],axis=-1)
def silhouette(p,shape=None,sz=(1280,720),offset=(0,0),scale=1):
    v=proj(rings(makeprofile(shape)),p)
    mask=np.zeros(sz,np.uint8)
    h=np.round(((v-np.array(offset))*scale)*16).astype(np.int32)
    for i,j in [(0,13),(13,14),(14,15),(15,16),(16,20),(20,21),(21,23),(23,24),(24,len(h)-1)]:
        a=h[i:j+1].reshape(-1,2)
        cv.fillConvexPoly(mask,cv.convexHull(a),255,shift=4)
    return mask
def diag(pairs,save,shape=None,clip='chair',cols=6,w=226):
    rows=[]
    th=round(w*1280/720)
    for key,p in pairs:
        im=read(key,clip)
        mask=silhouette(p,shape)
        edges,_=cv.findContours(mask,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)
        cv.drawContours(im,edges,-1,(30,62,255),2)
        v=proj(rings(makeprofile(shape)),p)
        for k in [0,12,17,19,22]:
            cv.polylines(im,[np.int32(v[k])],True,(126,240,100),1)
        im=cv.resize(im,(w,th),interpolation=cv.INTER_AREA)
        cv.putText(im,f'{key} {degrees(p)[0]:.0f}',(3,th-8),0,.52,(0,190,255),1,cv.LINE_AA)
        rows.append(im)
    while len(rows)%cols:rows.append(np.zeros_like(rows[0]))
    cv.imwrite(str(root/save),np.vstack([np.hstack(rows[i:i+cols]) for i in range(0,len(rows),cols)]),[cv.IMWRITE_JPEG_QUALITY,95])
if __name__=='__main__':
    ids,P,meta=getinit()
    writej(root/'init.json',dict(zip(ids,P)))
    print(P[::30])
    diag(list(zip(ids,P))[::12],'initial.jpg',cols=5,w=220)
