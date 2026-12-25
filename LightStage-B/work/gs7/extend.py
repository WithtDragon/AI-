from measure import *
from edgefit import data,solve
def add():
    sh,params,held=init('fit1.json')
    ids0,P,meta=getinit('prev','frames',offset=-29,seq=1)
    good=[*range(903,982,3),1002,1005]
    T=readj(root/'chair_track.json')
    bins=[]
    for i in good:
        l,t,w,h,ct,xb,b,wb,hb,cb,xc=T[str(i)]
        xc=xb+wb*.5
        u=l+w*.5
        if h<150:t=t-w*.93
        if i==1002:u=488
        a=np.interp(i,[900,940,954,969,981,1002,1008],[115,111,107,101,94,81,78])
        el=np.interp(i,[900,930,960,981,1002],[18,19,19,18,12])
        cx=((u+xc)/2);f=1225
        sc=(b-t)*.0985
        p=[f,cx,(t+b)/2+30,sc,a+np.rad2deg(np.arctan2(cx-360,f)),el+np.rad2deg(np.arctan2(640-.5*(t+b),f)),np.rad2deg(np.arctan2(u-xc,b-t))]
        def res(var):
            q=np.r_[f,var[:3],p[4],p[5],var[3]]
            rings2=proj(rings(makeprofile(sh)),q)
            top=rings2[-1];bot=rings2[:6].reshape(-1,2)
            return np.array([top[:,0].mean()-u,top[:,1].min()-t,(bot[:,0].max()+bot[:,0].min())*.5-xc,bot[:,1].max()-b])
        x,y,sc,ro=least_squares(res,[p[1],p[2],sc,p[6]]).x
        bins.append([f,x,y,sc,p[4],p[5],ro])
    good+=[i+2000 for i in ids0 if i<=42]
    bins.extend(P[:15])
    for j in [540,543,546,549,552,555,558,561]:
        t=readj(root/'frames_track.json')[str(j)]
        co=t[1]
        pp=[1180,290,663+(co-45)*.75,117.5-(co-45)*.08,-16,19,2.5]
        bins.append(pp);good.append(j+2000)
    groups=np.cumsum(np.diff([good[0]]+good)>8)
    X,_=solve(np.array(bins),sh,[data(imload(i)) for i in good],fixed=True,passes=19,group=groups,loos=2.4)
    for i,p in zip(good,X):params[i]=p
    print([(i,*np.round(degrees(p),1).tolist()) for i,p in zip(good[::3],X[::3])])
    diag(list(zip(good,X))[:29:3],'gap1.jpg',sh,cols=5,w=184)
    diag([(i-2000,p) for i,p in zip(good,X) if i>1900][::2],'extra1.jpg',sh,'frames',cols=6,w=175)
    held.update([918,966,2024,2555])
    writej(root/'fit2.json',dict(shape=sh,pose=params,holdout=sorted(held)))
    viz(sh,params,held,[2000,2018,2036,2540,2546,2552,2561,0,1227],(-45,45),(-4.6,2.0),(567,147),'ef.jpg')
if __name__=='__main__':add()
