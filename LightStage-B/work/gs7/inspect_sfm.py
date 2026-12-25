from base import *
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as SO
def take(tag='main',clip='chair',seq=0):
    res=readj(root/'experiments'/tag/'report.json')[str(seq)]
    ids=[int(Path(k).stem) for k in res['cameras']]
    ps=np.array([res['shot'][k] for k in res['cameras']])
    f=float(res['intrinsics'].split('params=[')[1].split(',')[0])
    Q=ps[:,:,:3]; C=-(Q.transpose(0,2,1)@ps[:,:,3,None]).squeeze()
    box=readj(root/(clip+'_track.json'))
    ann=np.array([box[str(i)] for i in ids])
    def find(xy):
        def fun(p):
            q=np.einsum('bij,bj->bi',Q,p[None]-C)
            return (q[:,:2]/q[:,2:]*f+[360,640]-xy).ravel()
        z=C+Q[:,2]*5
        val=least_squares(fun,z.mean(0),loss='soft_l1',f_scale=10,max_nfev=300)
        return val.x,fun(val.x).reshape(-1,2)
    bot,be=find(np.stack([ann[:,-1],ann[:,6]-43],1))
    top,te=find(np.stack([ann[:,0]+ann[:,2]/2,ann[:,1]+13],1))
    L=np.linalg.norm(top-bot)
    up=(top-bot)/L
    origin=bot+(top-bot)*.5
    b=C[0]-origin;b-=up*(up@b);b=-b/np.linalg.norm(b)
    a=np.cross(b,up); a/=np.linalg.norm(a)
    E=np.stack([a,b,up],axis=1)
    eye=(C-origin)@E
    az,el=np.arctan2(eye[:,0],-eye[:,1]),np.arctan2(eye[:,2],np.linalg.norm(eye[:,:2],axis=1))
    angles=np.unwrap(az)
    ax=Q@up
    print('H',L,'f',f,'top/bot med res',np.median(abs(te),axis=0),np.median(abs(be),axis=0))
    slopes=np.arctan2(-ax[:,0],-ax[:,1])
    D=np.linalg.norm(eye,axis=1)*9.5/L
    for j in range(0,len(ids),5):print(ids[j],np.round([np.degrees(angles[j]),np.degrees(el[j]),np.degrees(slopes[j]),D[j],*te[j],*be[j]],1))
    return ids,angles,el,slopes,D,te,be
if __name__=='__main__':take()
