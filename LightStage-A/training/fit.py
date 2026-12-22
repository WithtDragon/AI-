"""Train a local MLP that proposes five coarse views. Data comes from synth.py."""
import sys, json
from pathlib import Path
import numpy as np
root=Path(sys.argv[1])
data=np.fromfile(root/'features.bin',np.float32).reshape(-1,521)
y=data[:,0].astype(int)
Y=np.eye(5,dtype=np.float32)[y]
X=data[:,1:].copy()
n=len(X)-max(1000,len(X)//8)
m=X[:n].mean(0)
r=1/np.maximum(X[:n].std(0),.1)
X=np.clip((X-m)*r,-3.,3.)
rng=np.random.default_rng(7701)
pars=[]
for i,j in [(520,112),(112,48),(48,5)]:
    pars.extend([(rng.standard_normal((i,j))*np.sqrt(2/i)).astype('f'),np.zeros(j,np.float32)])
M=[np.zeros_like(x) for x in pars]
V=[np.zeros_like(x) for x in pars]
def softmax(z,temp=1):
    v=np.exp((z-z.max(1,keepdims=True))/temp)
    return v/v.sum(1,keepdims=True)
def forward(x):
    a=np.maximum(0,x@pars[0]+pars[1])
    b=np.maximum(0,a@pars[2]+pars[3])
    z=b@pars[4]+pars[5]
    return a,b,z
step=0
best=1e9
for epoch in range(32):
    idx=rng.permutation(n)
    for j in range(0,n,192):
        sel=idx[j:j+192]
        a,b,z=forward(X[sel])
        dz=(softmax(z)-Y[sel]*.98-.004)/len(sel)
        db=(dz@pars[4].T)*(b>0)
        da=(db@pars[2].T)*(a>0)
        d=[X[sel].T@da,da.sum(0),a.T@db,db.sum(0),b.T@dz,dz.sum(0)]
        step+=1
        rate=(.00125 if epoch<14 else .00052 if epoch<25 else .00023)*np.sqrt(1-.999**step)/(1-.9**step)
        for p,g,h,t in zip(pars,d,M,V):
            g+=p*.00018
            h*=.9
            h+=.1*g
            t*=.999
            t+=.001*g*g
            p-=rate*h/(np.sqrt(t)+1e-7)
    z=forward(X[n:])[-1]
    for temp in [1.0,1.1,1.2,1.35,1.5,1.7,1.9]:
        pred=softmax(z,temp)
        loss=-np.mean((np.log(pred+1e-8)*Y[n:]).sum(1))
        if loss<best:
            best=loss
            fitted=([p.copy() for p in pars],temp,epoch)
    if epoch%5==0:print(epoch,round(float(best),4),round(float((z.argmax(1)==y[n:]).mean()),3),flush=True)
pars,temp,epoch=fitted
def to(a):return np.round(a.ravel().astype(float),5).tolist()
p=softmax(forward(X[n:])[-1],temp)
correct=(p.argmax(1)==y[n:])
print('SYNTHETIC ONLY',n,len(y)-n,'epoch',epoch+1,'temperature',temp,'acc',float(correct.mean()))
cm=np.zeros((5,5),int)
np.add.at(cm,(y[n:],p.argmax(1)),1)
print(cm)
for t in [.45,.6,.7,.8,.9]:
    selected=p.max(1)>t
    print(t,selected.sum(),round(float(correct[selected].mean()),3))
model=dict(labels=['front','side','oblique','back','top'],temperature=temp,m=to(m),r=to(r),
    layers=[dict(w=to(w),b=to(b)) for w,b in zip(pars[::2],pars[1::2])])
(root/'model.js').write_text('globalThis.BottleModel='+json.dumps(model,separators=(',',':'))+';\n',encoding='utf8')
