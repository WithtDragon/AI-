"""Recover visible frames next to the foreground chair pole. Never supervise the covered pixels."""
from measure import *
from edgefit import data,solve
from scipy.interpolate import PchipInterpolator
from label import getUV,register,calibrate
def expand():
    sh,P,H=init('fit4.json')
    # Chair pole crosses the rightmost bottle edge at 1194. 1195 is clear.
    q=np.array(sorted(j for j in P if j not in H and j<1800))
    guess=PchipInterpolator(q,np.stack([P[i] for i in q]))
    add=[81,87,978,981,983,984,986,987,988,999,1000,1182,1183,1184,1195,1196]
    initpose=guess(add)
    for i,p in zip(add,initpose):
        if i in [983,984,986,987,988]:
            p[1]=dict(zip([983,984,986,987,988],[271,286,304,311,343]))[i]
            p[2]=690
        if i in [999,1000]:
            p[1]=[475,488][i-999]
            p[2:4]=[663,83.8]
    X,_=solve(initpose,sh,[data(read(i)) for i in add],fixed=True,passes=18,group=np.arange(len(add)),loos=1.4)
    # Match the printing in near-frontal shots to prevent duplicate letters when orbiting.
    ref=getUV(1227,P[1227],0.,sh)
    y,x=np.mgrid[:720,:276];mask=(x>64)&(x<197)&(y>31)&(y<596)
    for i,p in zip(add,X):
        if i>1180:
            corr=register(ref,getUV(i,p,0.,sh),mask)
            if corr:
                delta,stat=calibrate(p,sh,corr)
                if stat[5]<3 and stat[1]>.13 and stat[0]>10:p[1:]+=delta*.78
        P[i]=p
        print(i,np.round(p[1:4],2),np.round(degrees(p),2))
    diag([(i,P[i]) for i in add],'expand.jpg',sh,cols=8,w=198)
    P={i:p for i,p in P.items() if i not in [987,999,1183,1185,1188,1191,1194,2036,2039,2042,2561]}
    writej(root/'fit5.json',dict(shape=sh,pose=P,holdout=sorted(H),new=add,screened=True))
if __name__=='__main__':expand()
