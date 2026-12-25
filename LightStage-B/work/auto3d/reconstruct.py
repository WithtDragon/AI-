"""Per-object finishing passes for a real, newly inferred Hunyuan3D mesh.
No demo geometry, photographs, labels, or view coefficients are copied here.
"""
from local_env import *
import argparse,math,cv2 as cv,numpy as np,trimesh
from scipy.ndimage import gaussian_filter1d,median_filter
from PIL import Image
cv.setNumThreads(2)
def saturate(x):return np.clip(x,0.,1.)
def ease(x):
    x=saturate(x);return x*x*(3.-2.*x)
def interp(v,x):return np.interp(x,np.linspace(0,1,len(v)),v)
def profile(mask):
    rows,cols=np.nonzero(mask)
    if len(rows)<250:raise ValueError('主体太小，请换一张清晰照片')
    bottom=rows.max();top=rows.min();height=bottom-top+1
    valid=np.flatnonzero(np.any(mask,1))
    left=np.argmax(mask[valid],1);right=mask.shape[1]-1-np.argmax(mask[valid,::-1],1)
    t=np.arange(top,bottom+1)
    x0=np.interp(t,valid,left);x1=np.interp(t,valid,right)
    return np.float32(np.stack([t,(x0+x1)/2.,(x1-x0+1.)/2.],1))
class View:
    def __init__(self,file):
        self.rgba=np.asarray(Image.open(file).convert('RGBA'))
        self.pro=profile(self.rgba[:,:,3]>112)
        self.height=len(self.pro)
        self.t=np.linspace(0,1,self.height)
        self.yy,self.xx,self.radius=self.pro.T
        self.name=file.stem
        self.k=DIRECTIONS.index(self.name)
        self.rad=gaussian_filter1d(median_filter(self.radius,size=5),max(.8,self.height*.0027))
        self.cx=gaussian_filter1d(self.xx,max(.8,self.height*.005))
        self.body=np.median(self.rad[(self.t>.35)&(self.t<.88)])
        self.half=10.*self.body/self.height
        self.a=self.k*(-math.pi/2.)
        self.basis=np.array([np.cos(self.a),0.,-np.sin(self.a)])
        self.out=np.array([np.sin(self.a),0.,np.cos(self.a)])
        self.midcolor=np.median(self.rgba[self.rgba[:,:,3]>192,:3],0).astype('float32')
        # Shoulder of an upright spray. Ignore a small leading protrusion or a broad flange.
        slopes=gaussian_filter1d(self.rad/self.body,self.height*.009,order=1)
        gate=(self.t>.056)&(self.t<.496)
        self.jump=float(self.t[np.argmax(slopes*gate)])
        self.cylinder=float(np.std(self.rad[(self.t>.36)&(self.t<.9)])/self.body)
        self.collar=float(np.median(self.rad[(self.t>self.jump*.61)&(self.t<self.jump*.89)])/self.body)
        self.ratio=np.clip(interp(self.rad,.31)/max(1,interp(self.rad,.86)),.84,1.24)
    def sample(self,x,t):
        y=interp(self.yy,t)
        px=interp(self.cx,t)+interp(self.rad,t)*x
        return cv.remap(self.rgba,np.asarray(px,np.float32),np.asarray(y,np.float32),cv.INTER_LINEAR,borderMode=cv.BORDER_CONSTANT)
    def row(self,z,shoulder):
        t=(3.024-z)/8.024
        f=t/(t+(1.-t)/self.ratio)
        return self.jump+(1.-self.jump)*f
    def info(self):
        return dict(height=self.height,halfwidth=float(self.half),shoulder=self.jump,collar_ratio=self.collar,width_dispersion=self.cylinder)
def rshape(v):
    lo=v.min(0);hi=v.max(0)
    return (v-(lo+hi)*.5)*10./(hi[1]-lo[1]),(lo+hi)*.5,(hi[1]-lo[1])/10.
def outline(axis,t,bins=334):
    k=np.rint(t*(bins-1)).astype(int).clip(0,bins-1);hi=np.full(bins,-np.inf);lo=-hi
    np.maximum.at(hi,k,axis);np.minimum.at(lo,k,axis)
    good=np.nonzero(np.isfinite(hi))[0]
    if len(good)<3:raise ValueError('模型高度不足')
    x=np.arange(bins)
    return tuple(gaussian_filter1d(np.interp(x,good,q[good]),1.65) for q in (lo,hi))
def pump_fit(v,views):
    table={k:z.info() for k,z in views.items()};fv=views['front']
    z=rshape(v)[0];t=(5-z[:,1])*.1
    (l,r),(a,b)=[outline(z[:,i],t) for i in (0,2)]
    h=(r-l)*.5;w=(b-a)*.5
    n=len(h);t0=np.arange(n)/(n-1.)
    body=(t0>.34)&(t0<.88)
    qa,qb=[float(np.median(q[body])) for q in (h,w)]
    step=np.argmax(gaussian_filter1d(h+w,2.7,order=1)*((t0>.088)&(t0<.42)))
    cut=float(t0[step])
    is_pump=bool(.117<fv.jump<.309 and .59<fv.half<1.565 and fv.cylinder<.139 and .24<fv.collar<.8 and .117<cut<.344 and abs(cut-fv.jump)<.096)
    info=dict(views=table,suitable=is_pump,predicted_axes=[qa,qb],network_shoulder=cut,fit_type='upright elliptical pump' if is_pump else 'unmodified network mesh')
    if not is_pump:return None,info
    def axis(tag,prior,cross):
        obs=[z.half for k,z in views.items() if z.k%2==tag and z.cylinder<.17 and abs(z.jump-cut)<.11]
        return .845*float(np.median(obs))+.155*prior if obs else cross
    ax=axis(0,qa,qa);ay=axis(1,qb,ax*qb/qa)
    ay=np.clip(ay,ax*.48,ax*1.52)
    if not (.88<ax<1.63 and .767<ay<1.6 and fv.cylinder<.103):info['suitable']=False;info['fit_type']='unmodified network mesh';return None,info
    info['fitted_axes']=[float(ax),float(ay)]
    # Preserve the network topology and observed defects. Reduce a false ridge
    # at the liquid level only in the explicitly requested straight-bottle mode.
    # Find envelopes over a band instead of one bin. Marching-cubes vertex
    # density is very uneven at shallow angles, causing spurious necks.
    from scipy.ndimage import maximum_filter1d
    def bounds(a):
        bins=226;ix=np.clip(np.rint(t*(bins-1)).astype(int),0,bins-1)
        def edge(x):
            ex=np.full(bins,-np.inf);np.maximum.at(ex,ix,x)
            ex=maximum_filter1d(ex,5)
            ok=np.nonzero(np.isfinite(ex))[0]
            return gaussian_filter1d(np.interp(np.arange(bins),ok,ex[ok]),1.88)
        return -edge(-a),edge(a)
    q=z.copy()
    # Keep the rolled shoulder and foot. Carry the nearest straight side
    # correction through each cap rather than letting the ends flare.
    for i,target in [(0,ax),(2,ay)]:
        bot,top=bounds(z[:,i])
        ti=np.clip(t,cut+.043,.958)
        cen=interp((bot+top)*.5,ti)
        rho=np.maximum(.28,interp((top-bot)*.5,ti))
        q[:,i]=z[:,i]+ease((t-cut+.039)/.036)*((z[:,i]-cen)*(target/rho)-z[:,i])
    raw=q[:,[0,2]]/[ax,ay];rho=np.linalg.norm(raw,axis=1)
    # In the straight region remove view-dependent bulges and the spurious
    # liquid ring. A small coherent residual from the observed outlines stays.
    obs=[]
    for view in views.values():
        if view.cylinder>.1:continue
        ti=view.jump+(np.clip(t,cut+.058,.938)-cut)/(1-cut)*(1-view.jump)
        smooth=gaussian_filter1d(view.rad,view.height*.008)
        residual=(smooth-gaussian_filter1d(smooth,view.height*.069))/view.body
        obs.append(interp(residual,ti))
    rel=1.+(.47*np.clip(np.median(obs,0),-.017,.017) if obs else 0.)
    blend=ease((t-cut-.003)/.026)*ease((.991-t)/.02)*ease((rho-.62)/.21)
    q[:,[0,2]]*=1.-(.929*blend*(rho-rel)/np.maximum(.45,rho))[:,None]
    i=(t>.32)&(t<.91)
    info['straight_radius_cv_before']=float(np.std(np.linalg.norm(z[i][:,[0,2]]/[qa,qb],axis=1)))
    info['straight_radius_cv_after']=float(np.std(np.linalg.norm(q[i][:,[0,2]]/[ax,ay],axis=1)))
    return q*rshape(v)[2]+rshape(v)[1],info
def paint_mesh(mesh,views,pump):
    # Orthographic projection into foreground masks. Unseen areas receive a
    # neutral per-row color estimate. The original, unpainted file is kept.
    v=rshape(np.array(mesh.vertices))[0];t=(5.-v[:,1])*.1
    n=np.array(mesh.vertex_normals,dtype='float32')
    col=np.zeros_like(v);ws=np.zeros(len(v)); fallback=np.zeros_like(v)
    for name,z in views.items():
        p=v@z.basis
        l,r=outline(p,t)
        cx=interp((r+l)*.5,t)
        rad=np.maximum(.055,interp((r-l)*.5,t))
        if pump:
            tv=np.where(t<pump,t/pump*z.jump,z.jump+(t-pump)/(1-pump)*(1-z.jump))
        else:tv=t
        u=np.clip((p-cx)/rad,-.979,.979)
        # Use a tall 2-D lookup grid within OpenCV's image-size limit.
        width=512
        def tiled(x):return np.pad(x,(0,(-len(x))%width),mode='edge').reshape(-1,width)
        rgba=z.sample(tiled(u),tiled(np.clip(tv,.005,.995))).reshape(-1,4)[:len(u)].astype('float32')
        weight=np.maximum(0.,n@z.out)**3*(rgba[:,3]/255.)*ease((1.-abs(u))/.09)
        rgb=rgba[:,:3]
        neutral=np.float32(z.midcolor)
        fallback+=(neutral*.77+np.mean(neutral)*.23)/len(views)
        col+=weight[:,None]*rgb
        ws+=weight
    w=ease(ws/.105)
    result=col/np.maximum(.000001,ws[:,None])*w[:,None]+fallback*(1.-w[:,None])
    rgb=np.clip(result,0.,255.)
    rgba=np.column_stack((rgb,np.full(len(v),255.)))
    tinted=trimesh.Trimesh(vertices=mesh.vertices.copy(),faces=mesh.faces.copy(),vertex_colors=rgba.astype('uint8'),process=False)
    return tinted,round(float((ws>.105).mean()),4)
def finish(inputdir,folder,mode='auto'):
    inputdir=Path(inputdir);folder=Path(folder)
    summary=json.loads((folder/'geometry.json').read_bytes())
    views={k:View(inputdir/(k+'.png')) for k in summary['views']}
    g=np.load(folder/'geometry.npz',allow_pickle=False)
    raw=trimesh.Trimesh(vertices=g['v'],faces=g['f'],process=False)
    if len(raw.vertices)!=summary['vertices']:raise ValueError('Mesh size mismatch')
    new,detail=pump_fit(np.asarray(raw.vertices),views)
    use_bottle=mode=='bottle' and new is not None
    mesh=trimesh.Trimesh(vertices=new,faces=raw.faces,process=False) if use_bottle else raw.copy()
    if not mesh.is_winding_consistent:
        mesh.fix_normals()
    if mesh.volume<0:mesh.invert()
    if not mesh.is_watertight:
        mesh.fill_holes()
    # No contour changes unless the bottle-specific option was selected.
    painted,coverage=paint_mesh(mesh,views,detail['network_shoulder'] if use_bottle else None)
    uv=False;uv_error=None
    exported=painted
    if use_bottle:
        try:
            from wrap import bake
            exported=bake(mesh,views,detail,folder);uv=True
        except Exception as e:
            import traceback;traceback.print_exc()
            uv_error=str(e)[:200]
    exported.export(folder/'Photo_color.glb',include_normals=True)
    reload=trimesh.load(folder/'Photo_color.glb',force='mesh',process=False)
    assert len(reload.faces)==len(painted.faces) and np.isfinite(reload.vertices).all()
    if uv:assert reload.visual.uv is not None and reload.visual.material.baseColorTexture is not None

    report=dict(method='multiview silhouette fit with Hunyuan mesh prior' if use_bottle else 'Hunyuan3D mesh',color='cylindrical UV reprojection' if uv else 'directional vertex projection with median fallback',uv=uv,uv_error=uv_error,coverage_by_vertex=coverage,
                original_watertight=bool(raw.is_watertight),processed_watertight=bool(painted.is_watertight),fit=detail,requested=mode,optical=False)
    if use_bottle:
        try:
            from optical_fit import make_asset
            report['auto_asset']=make_asset(folder,views,detail);report['optical']=True
        except Exception as err:
            import traceback;traceback.print_exc()
            report['optical_error']=str(err)[:190]
    write_json(folder/'finish.json',report)
    from mesh_page import build
    build(folder,raw,painted,report)
    print('FINISH',json.dumps(report,ensure_ascii=False),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('inputdir');p.add_argument('folder');p.add_argument('--mode',choices=['bottle','auto'],default='auto')
    a=p.parse_args();finish(a.inputdir,a.folder,a.mode)
