"""Register additional frames in large azimuth gaps. No input held-out RGB becomes a target."""
from measure import *
from edgefit import data,solve
from label import getUV,register,calibrate
from scipy.interpolate import PchipInterpolator
def extend():
    sh,P,H=init('fit3.json')
    q=np.array(sorted(j for j in P if j not in H and j<=900))
    guess=PchipInterpolator(q,np.stack([P[i] for i in q]))
    # Avoid the table occluder, and keep at least +/- 3 source frames away from protected poses.
    extra=[]
    for j in range(0,len(q)-1):
        a,b=q[j:j+2]
        arc=abs(P[b][4]-P[a][4])
        if arc<3.25 and not (47<a<104 or 489<a<558):continue
        for i in range(a+2,b,2):
            if not i in P and min(abs(i-k) for k in H)>=3:extra.append(i)
    p0=guess(extra)
    print('extra',extra,'frame count',len(extra))
    X,_=solve(p0,sh,[data(read(i)) for i in extra],fixed=True,passes=12,group=np.arange(len(p0)),loos=.38)
    for i,p in zip(extra,X):P[i]=p
    step=sorted([*extra,0,60,114,234,306,474,600,780])
    diag([(i,P[i]) for i in step[::3]],'coverage.jpg',sh,cols=6,w=150)
    writej(root/'fit4.json',dict(shape=sh,pose=P,holdout=sorted(H),extra=extra))
if __name__=='__main__': extend()
