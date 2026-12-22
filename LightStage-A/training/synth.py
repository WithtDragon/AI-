"""Small randomized bottle/box projections for a *coarse* offline view suggestion.
No photos are downloaded. The team's reference images are not in this generator.
python synth.py temp_dir 5000
"""
import sys, math, random, time
from pathlib import Path
import numpy as np
import cv2
from concurrent.futures import ProcessPoolExecutor

R=80
def produce(args):
    seed,count=args
    cv2.setNumThreads(1)
    rng=np.random.default_rng(seed)
    gen=random.Random(seed)
    u=gen.uniform
    n=gen.randrange
    batch=np.empty((count,R*R+1),np.uint8)
    a=(np.arange(20)+.5)*math.pi/10
    cs=np.stack([np.cos(a),np.sin(a)],1)
    sn=np.sign(cs)
    sn2=np.abs(cs)
    for i in range(count):
        k=(seed*177+i)%5
        azi=math.radians([u(-14,14),u(76,104),u(31,58),u(160,200),u(-180,180)][k]*gen.choice([1,-1]))
        elev=math.radians(u(57,88) if k==4 else u(-5,18))
        ca,sa=math.cos(azi),math.sin(azi)
        ce,se=math.cos(elev),math.sin(elev)
        tilt=u(-.088,.088)
        ct,st=math.cos(tilt),math.sin(tilt)
        M=np.array([[ct,-st,0],[st,ct,0],[0,0,1]])@np.array([[ca,sa,0],[sa*se,-ca*se,-ce],[sa*ce,-ca*ce,se]])
        r=u(2.6,8.0)
        def project(points):
            xy=points@M.T
            return xy[:,:2]*(r/(r-xy[:,2:3]))
        w=u(.39,.96)*.5
        box=u(0,1)<.17
        roundb=not box and u(0,1)<.3
        d=w if roundb else w*u(.42,.89)
        H=1.0 if box else u(.62,.86)
        cw=min(w*.88,u(.09,.21))
        cd=cw*u(.76,1.05)
        t0=n(42,228)
        t1=n(72,242)
        back=n(35,254)
        glass=not box and u(0,1)<.62
        curve=(1 if roundb else u(.15,.49)) if not box else .04
        def ring(x,y,exp):
            return sn*sn2**exp*np.array((x,y))
        blocks=[]
        def solid(x,y,exp,zs,base,style,shade):
            xy=ring(x,y,exp)
            vert=np.concatenate([np.c_[xy*p,np.full(20,z-.5)] for z,p in zs],axis=0)
            blocks.append((project(vert).reshape((-1,20,2)),base,style,shade))
        solid(w,d,curve,[(0,.94),(.04,1),(H-.08,1),(H,.78)] if not box else [(0,1),(H,1)],t0,'body',n(-50,50))
        if not box:
            neck=H+u(.02,.075)
            solid(cw*.61,cd*.61,.98,[(H-.015,1),(neck,1)],t1,'neck',20)
            solid(cw,cd,gen.choice([1.,1.,.37]),[(neck,1),(.99,1),(1,.94)],n(12,234),'cap',n(-40,40))
        allxy=np.concatenate([b[0].reshape((-1,2)) for b in blocks],axis=0)
        span=np.ptp(allxy,axis=0)
        off=(allxy.min(0)+allxy.max(0))*.5
        scale=u(.823,.959)*R/span.max()
        center=np.array([u(-2,2),u(-2,2)])+R*.5
        def pix(xy):return np.rint((xy-off)*scale+center).astype(np.int32)
        im=np.full((R,R),back,np.uint8)
        def col(x):return int(max(0,min(255,x)))
        for v,base,style,shade in blocks:
            p=pix(v)
            hull=cv2.convexHull(p.reshape((-1,2)))
            cv2.fillConvexPoly(im,hull,base)
            if style!='neck':
                # Side-dependent shading and reflected edge strips.
                order=np.argsort(v[-1,:,0])
                left0=int(order[0]);right0=int(order[-1])
                for ii in range(left0-1,left0-21,-1):
                    j=ii%20
                    quad=np.vstack([p[:,j],p[::-1,(j+1)%20]])
                    x1,x2=v[-1,j,0],v[-1,(j+1)%20,0]
                    f=min(1.0,max(0.0,(x1-v[-1,:,0].min())/(np.ptp(v[-1,:,0])+.0001)))
                    tone=base+shade*(2*f-1)
                    if glass or style=='cap':
                        if n(9)==0: tone+=u(12,75)
                        if n(11)==0:tone-=n(7,42)
                    if style=='body' and abs(math.sin(azi))>.15:
                        tone+=25*math.cos(azi*2+.3*ii)
                    cv2.fillPoly(im,[quad],col(tone))
                    if j==right0:break
            cv2.fillConvexPoly(im,p[-1],col(base+u(-31,49)))
            cv2.polylines(im,[hull],True,col(base+gen.choice([-1,1])*u(24,115)),1)
            if style=='body':
                if glass:
                    for j in [1,-2]:
                        cv2.polylines(im,[p[j]],True,n(40,245),1)
                # A paper label on the front, less often a back label.
                face=1 if ca>=0 else -1
                draw=(ca>0 and abs(ca)>.15) or (ca<0 and n(3)==0)
                if draw:
                    half=w*u(.49,.90)
                    mid=H*u(.38,.59)
                    rh=H*u(.17,.34)
                    paper=gen.choice([n(160,251),n(130,245),n(10,89)])
                    ink=n(12,90) if paper>100 else n(148,252)
                    if n(5)==0:paper=base
                    def labelrect(l,b,r,t,color):
                        P=np.array([[l*half,-d*face,mid+b*rh-.5],[r*half,-d*face,mid+b*rh-.5],
                            [r*half,-d*face,mid+t*rh-.5],[l*half,-d*face,mid+t*rh-.5]])
                        cv2.fillConvexPoly(im,pix(project(P)),col(color))
                    labelrect(-1,-1,1,1,paper)
                    if face>0:
                        y0=u(-.12,.32)
                        halftext=u(.42,.89)
                        labelrect(-halftext,y0-.06,halftext,y0+.07,ink)
                        labelrect(-.31,y0-.29,.31,y0-.26,ink)
                        if n(3)>0:labelrect(-.23,.64,.23,.66,(ink+paper)/2)
                        labelrect(-.45,-.74,.45,-.72,(ink+paper)/2)
                    else:
                        for yy in range(-7,8,2):labelrect(-.78,yy/10,.73,yy/10+.02,(ink*2+paper)/3)
        if n(5)==0:im=255-im
        sd=u(.32,1.09)
        im=cv2.GaussianBlur(im,(5,5),sd)
        noise=rng.normal(0,u(.7,4.7),im.shape)
        ramp=np.linspace(u(-13,13),u(-13,13),R).reshape((1,R))
        im=np.uint8(np.clip(im+noise+ramp,0,255))
        batch[i,0]=k
        batch[i,1:]=im.ravel()
    return batch

if __name__=='__main__':
    out=Path(sys.argv[1])
    count=int(sys.argv[2]) if len(sys.argv)>2 else 20000
    assert count%500==0
    t=time.monotonic()
    with (out/'train.bin').open('wb') as f, ProcessPoolExecutor(max_workers=5) as pool:
        for idx,b in enumerate(pool.map(produce,[(int(72206+x),500) for x in range(count//500)])):
            if idx==0:
                imgs=b[:50,1:].reshape(10,5,R,R).transpose(0,2,1,3).reshape(10*R,5*R)
                cv2.imwrite(str(out/'bottles.png'),imgs)
            f.write(b.tobytes())
            if (idx+1)%8==0:print((idx+1)*500,round(time.monotonic()-t,1),flush=True)
    print('Done',count,flush=True)
