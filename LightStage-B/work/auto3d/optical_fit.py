"""Fit a limited straight spray template. Internal layers and all optical
parameters are estimates. Inputs are this job's alpha crops and mesh axes.
"""
from local_env import *
from reconstruct import View,ease,saturate,interp,cv,Image,np,gaussian_filter1d
GS=BASE.parent/'gs7'
def store_image(path,data):
    Image.fromarray(np.uint8(np.clip(data,0,255)+.49)).save(path)
def pump_image(views,path):
    theta,z=np.meshgrid(((np.arange(512)+.5)/512-.5)*2*np.pi,5.1-(np.arange(330)+.5)/330*2.1)
    collected=np.zeros(z.shape+(3,));w=np.zeros_like(z)
    med=[]
    for v in views.values():
        a=theta-v.a
        t=np.clip((5.-z)/1.976,.045,.992)*v.jump
        rgb=v.sample(np.sin(a).clip(-.977,.977),t)
        med.append(np.median(rgb[(z>3.15)&(z<4.94)&(np.cos(a)>.6),:3],0))
        f=np.maximum(0,np.cos(a))**3*(rgb[:,:,3]/255.)
        collected+=rgb[:,:,:3]*f[:,:,None];w+=f
    mid=np.median(med,0)
    observed=collected/np.maximum(1.e-5,w[:,:,None])
    # Dampen fixed bright stripes caused by the capture lamp.
    obs=np.clip(observed-mid,-54,56)*.63+mid
    data=(obs-mid)*ease(w/.13)[:,:,None]+mid
    store_image(path,cv.GaussianBlur(np.float32(data),(3,3),.71))
    return mid
def print_image(v,path):
    if not v:
        store_image(path,np.zeros((2240,640,4),np.uint8))
        return 0.
    angle,z=np.meshgrid(((np.arange(320)+.5)/320-.5)*2.24,2.45-7.*(np.arange(1120)+.5)/1120)
    col=v.sample(np.sin(angle),v.row(z,3.024))
    rgb=np.float32(col[:,:,:3]);Y=rgb@[.26,.66,.08]
    lo=cv.morphologyEx(Y,cv.MORPH_OPEN,cv.getStructuringElement(cv.MORPH_ELLIPSE,(41,41)))
    hi=cv.morphologyEx(Y,cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(21,21)))
    high=Y-lo;dark=hi-Y
    # Thin highlights persisting along the wall and refraction are unreliable.
    persist=cv.blur(np.float32(high>27.),(5,199))
    strokes=ease((high-10)/43.)*ease((Y-77.)/66.)*(1.-.87*ease((persist-.41)/.37))
    negative=ease((dark-18.)/56.)*ease((hi-104.)/67.)*.87
    whiteness=(rgb.min(2)+9)/(rgb.max(2)+9)
    white=ease((whiteness-.5)/.31)*ease((Y-122)/66.)
    # Long narrow ridges in an air gap are commonly room lights or tubing.
    # Keep lateral strokes crossing them so the name and logos remain legible.
    narrow=cv.morphologyEx(np.float32(high),cv.MORPH_OPEN,np.ones((87,1),np.uint8))
    repeated=cv.dilate(narrow,np.ones((11,5),np.uint8))
    center_rel=cv.blur(np.float32(Y),(3,102))
    border=cv.blur(np.float32(Y),(31,105))
    line=ease((repeated-12.)/24.)*ease((center_rel-border-8.)/21.)
    narrow_support=cv.blur(np.float32(high>15.),(27,7))
    broad=ease((narrow_support-.52)/.37)
    scatter=np.maximum(line,ease((persist-.58)/.315)*ease((center_rel-border-8.)/24.))*(1.-broad)
    # A desaturated high-frequency stroke is usually direct ink. The lower
    # contrast colored print from the opposite side should come through the
    # optical model, instead of being affixed twice at full opacity.
    achrom=ease((whiteness-.237)/.438)
    pale=ease((Y-71)/76.)
    pigment=strokes*(.115+.885*np.maximum(achrom,pale*.79))
    shade=negative*(.39+.58*achrom)
    a=np.maximum.reduce([pigment,shade,white])*(1.-.981*scatter)
    # Mask vertical flare in front of a featureless shoulder above the first
    # true horizontal strokes. Never synthesize missing lettering.
    area=cv.blur(np.float32(a>.4),(55,9))
    sparse=ease((.286-area)/.21)*ease((z-.62)/.88)
    a*=1.-.92*sparse
    a*=1.-.32*ease((persist-.59)/.29)
    if v.name=='front':
        # Compare local colour with a much larger neighbourhood. Printing can
        # be dark saturated pigment at the same brightness as the bottle.
        # Require colour contrast on both sides to avoid isolated edge glints.
        base=cv.GaussianBlur(rgb,(0,0),22.,sigmaY=18.)
        chroma=rgb-rgb.mean(2,keepdims=True)
        dc=chroma-(base-base.mean(2,keepdims=True))
        hue_jump=np.linalg.norm(dc,axis=2)
        tint=ease((hue_jump-7.)/14.)*ease((rgb.max(2)-82.)/38.)
        local=cv.blur(np.float32(tint>.45),(15,17))
        region=ease((local-.22)/.42)*ease((.89-abs(angle))/.19)*(1.-.92*sparse)*(1.-.98*scatter)
        a=np.maximum(a,.89*tint*region*(1.-scatter))
        # Preserve saturated pigment surrounded by resolved ink even when it
        # has the same luminance as the liquid. Estimate the colour axes in
        # this image, never draw lettering or symbols into the texture.
        R,G,B=rgb.transpose(2,0,1)
        ref=np.median(rgb[(np.abs(angle)<.74)&(z>1.55)],axis=0)
        chroma_weight=ease((min(ref[1],ref[2])-ref[0]-6.)/21.)
        neighborhood=cv.blur(np.float32(white>.33),(109,93))
        anchored=ease((neighborhood-.012)/.067)
        blue=ease((B-G-13.)/15.)*ease((B-125.)/32.)*ease((B-R-52.)/53.)
        green=ease((G-B-5.)/11.)*ease((G-79.)/36.)*ease((G-R-24.)/36.)
        direct=np.maximum(blue,.69*green)*anchored*ease((.89-abs(angle))/.20)
        direct=cv.morphologyEx(np.float32(direct),cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(7,9)))
        direct*=chroma_weight*(1.-.86*scatter)
        a=np.maximum(a,.98*direct)
    if v.name=='back':
        # Reverse print is commonly pale on a tinted transparent background.
        # Retain locally resolved short strokes. Reject long specular bands.
        lowpass=cv.GaussianBlur(np.float32(Y),(0,0),4.2)
        diff=Y-lowpass
        activity=cv.blur(np.float32(abs(diff)>8.5),(23,28))
        support=ease((activity-.16)/.29)*ease((Y-73.)/64.)
        glyph=ease((diff-.6)/14.)*ease((whiteness-.24)/.38)
        a=np.maximum(a,.97*glyph*support*(1.-.96*scatter))
        a=np.minimum(1.,a*(1.+.78*support))
    a=np.where(a>.13,a,0.)
    a*=ease((1.08-abs(angle))/.17)*ease((z+4.55)/.14)*ease((2.45-z)/.13)
    a*=col[:,:,3]/255.
    a=cv.GaussianBlur(np.float32(a),(3,3),.55)
    a[a<.09]=0
    bright=1.+ease((Y-84)/72.)*.245
    ink=rgb*bright[:,:,None]
    if v.name=='front':
        ink+=((tint*region*.32)[:,:,None])*dc
        vivid=rgb*np.float32([1.12,1.12,1.06])+dc*.20
        ink=ink*(1.-direct[:,:,None])+vivid*direct[:,:,None]
        ink=np.minimum(ink,249.)
    if v.name=='back':
        ink+=support[:,:,None]*glyph[:,:,None]*np.maximum(0.,np.float32([208.,230.,233.])-ink)*.63
    ink[a==0]=0.
    store_image(path,cv.resize(np.float32(np.dstack([ink,a*255.])),(640,2240),interpolation=cv.INTER_LINEAR))
    return round(float((a>.28).mean()),4)
def slope_image(views,folder):
    theta,z=np.meshgrid(((np.arange(192)+.5)/192-.5)*2*np.pi,np.linspace(-4.74,2.814,56))
    dr=np.zeros_like(z);total=np.zeros_like(z)
    for v in views.values():
        a=theta-v.a
        amount=np.abs(np.sin(a))**6
        x=interp(v.rad,v.row(z,3.024))/v.body
        edge=gaussian_filter1d(x,1.4,axis=0)-gaussian_filter1d(x,4.7,axis=0)
        dr+=np.clip(.42*edge,-.006,.006)*amount;total+=amount
    dr/=np.maximum(total,.69)
    dr*=ease((z+4.74)/.58)*ease((2.814-z)/.56)
    da=(np.roll(dr,-1,1)-np.roll(dr,1,1))*(192/(4*np.pi))
    dz=np.gradient(dr,axis=0)*(55/(2.814+4.74))
    store_image(folder/'slope.png',255.*(.5+np.stack([da/.102,dz/.082,dr/.02],-1)))
    write_json(folder/'shell-fit.json',dict(displacement=np.round(dr,7).tolist(),z=z[:,0].tolist(),source='sparse outline estimates'))
def liquid(views):
    # Only enable if at least 2 angles agree on a strong transition. Liquid
    # boundaries and graphics cannot be reliably separated from one image.
    x,t=np.meshgrid(np.linspace(-.83,.83,90),np.linspace(.11,.836,320))
    responses=[];t0=t[:,0]
    for v in views.values():
        a=v.sample(x,v.row(3.024-8.024*t,3.024))[:,:,:3].astype(float)
        f=np.median(np.linalg.norm(gaussian_filter1d(a,2.,axis=0,order=1),axis=2),1)
        f=gaussian_filter1d(f,4,axis=0)
        q=f/(np.median(f)+1.7)
        responses.append((1.35 if v.k%2 else 1.)*q)
    scores=np.array(responses)
    agg=np.mean(np.minimum(3.5,scores),axis=0)
    k=np.argmax(agg)
    level=round(float(np.clip(3.024-8.024*t0[k],-4.1,2.73)),3)
    ok=sum(scores[:,k]>1.24)>=2 and agg[k]>1.57
    return level,bool(ok),round(float(agg[k]),3)
def estimate_tint(views):
    # Center of the liquid often sees a warm table. Pool neutral areas near
    # the upper unprinted side walls first. Normalize exposure per direction.
    probe=[]
    x,t=np.meshgrid(np.linspace(-.782,.782,117),np.linspace(.052,.135,72))
    for v in views.values():
        rgb=v.sample(x,v.row(3.024-8.024*t,3.024))[:,:,:3].astype(float)
        floor=np.percentile(rgb,43,axis=(0,1))
        y=(floor+6.)/(max(floor)+6.)
        probe.append(y)
    top=np.median(probe,0)
    mid=np.median([v.midcolor for v in views.values()],0)
    whole=(mid+14.)/(np.max(mid)+14.)
    mix=top*.84+whole*.16
    return mix/np.max(mix)
def cap_yaw(views):
    # Direction of slope on a tilted hood. Assumes the nozzle is on the high
    # side of an oblique cap. A level cap gives no useful direction.
    obs={}
    for name,v in views.items():
        core=(v.t>.021)&(v.t<.065)
        taper=(v.t>.15)&(v.t<.91)
        roll=np.polyfit(v.yy[taper],v.cx[taper],1)[0]
        mid=np.median(v.cx[core]);r=np.median(v.rad[core])
        u=np.arange(int(mid-r*.71),int(mid+r*.71))
        if len(u)<13 or u.min()<0 or u.max()>=v.rgba.shape[1]:continue
        y=np.argmax(v.rgba[:,u,3]>127.,0)
        if np.ptp(y)>r*.67:continue
        m,b=np.polyfit(u,y,1)
        if np.median(np.abs(y-(m*u+b)))>max(1.5,.045*r):continue
        obs[name]=round(float(-m-roll),4)
    if not all(k in obs for k in DIRECTIONS):
        return 0.,obs
    si=(obs['front']-obs['back'])*.5
    co=(obs['left']-obs['right'])*.5
    if min(.31-np.hypot(si,co),np.hypot(si,co)-.042)<0:return 0.,obs
    return round(float(np.rad2deg(np.arctan2(si,co))),1),obs

def make_asset(folder,views,detail):
    sys.path.insert(0,str(GS));from studio_pack import assemble
    dest=Path(folder)/'materials';dest.mkdir(exist_ok=True)
    c=json.loads((GS/'bottle.json').read_bytes())
    axis=detail['fitted_axes']
    c.update(resin=3,name='LightStage · Spray Fit',outer=axis,notes='直身透明喷雾模板。全高按 218 mm 估计。内构、液面、壁厚、喷嘴、折射率和表面色均需复核。')
    def radius(t,d,u):
        return round(float(np.clip(np.median([10.*interp(v.rad,t*v.jump)/v.height/max(1.,v.ratio**.93) for v in views.values()]),d,u)),5)
    c.update(collarRadius=radius(.754,.507,min(.677,min(axis)*.974)),ringRadius=radius(.441,.378,.466),tipRadius=radius(.21,.327,.409))
    c['ringRadius']=min(c['ringRadius'],c['collarRadius']-.029)
    c['tipRadius']=min(c['tipRadius'],c['ringRadius']-.032)
    c['nozzleAngle'],slopes=cap_yaw(views)
    c['stem']=[[round(-.18*(k/11)**2,5),0.,round(2.28-k*.636,4)] for k in range(12)]
    c['level'],c['fluid'],strength=liquid(views)
    c['stemVisible']=True
    ink={k:print_image(views.get(k),dest/(k+'.png')) for k in ('front','back')}
    cap=pump_image(views,dest/'pump.png')
    rgb=estimate_tint(views)
    falloff=-np.log(np.clip(rgb,.195,1.))
    c['wallAttenuation']=np.round(.43+11.8*falloff*np.clip(1.22-1.45*rgb+.49,.64,1.),3).tolist()
    c['liquidAttenuation']=np.round(.009+.469*falloff*np.clip(1.33-.81*rgb,.55,1.),3).tolist()
    # Estimates are made in a dark environment. Partially discount the
    # dominant cast of the wall at grazing angles for dyed resin.
    cap=np.maximum(cap,10.)/255.
    cap=cap.max()*(cap/cap.max())**.95
    c['capColor']=np.round(cap,4).tolist()
    c['bodyColor']=np.round(rgb,4).tolist()
    slope_image(views,dest)
    report=dict(family='straight spray template',hood_slopes=slopes,estimated_nozzle_yaw=c['nozzleAngle'],inferred=['spray direction','internal geometry','scale','tube','IOR','liquid','pump mechanism','optical coefficients'],
                measured=['apparent proportions','photographic colors'],labels=ink,outer=axis,estimated_level=c['level'],liquid_enabled=c['fluid'],transition=strength)
    c['estimates']=report
    write_json(dest/'bottle.json',c)
    assemble(asset=dest,output=Path(folder)/'Optical.html')
    return report
