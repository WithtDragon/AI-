"""Appearance validation at exact held cameras and temporal consistency during a complete orbit.
All depths, normal directions, and camera angles are estimates in a normalized coordinate system."""
from finer import *
from collections import Counter
def testviews(fit):
    sh,P,H=init(fit)
    return [makeview(i,P[i],sh) for i in sorted(H)]
def percent(row):
    v=np.array(row)
    return {'mean':float(np.mean(v)),'median':float(np.median(v)),'p95':float(np.percentile(v,95)),'max':float(v.max()),'worst_angles':np.round(np.argsort(-v)[:10]*(360./len(v)),2)}
def orbit(m,color,n=720,elev=15.,height=600):
    w=round(height*.274)
    # Compare adjacent rendered colors at half-degree intervals. Static background is excluded.
    buf=[]
    for a in np.linspace(0,360,n+1):
        v=view_std(float(a),elev,height,w)
        y=draw(m,v,None if color is None else color(v)).clamp(0,1)
        buf.append(y.half())
    seam=float((buf[0]-buf[-1]).abs().float().max())
    v=torch.stack(buf[:-1]);del buf
    vel=[];acc=[];texture=[]
    # Fixed central band within the projected side walls, using the identical sample area for each run.
    for j in range(0,len(v),40):
        idx=torch.arange(j,min(j+40,len(v)),device='cuda')
        def crop(i):return v[i%len(v),:,round(.243*height):round(.88*height),round(.314*w):round(.686*w)].float()
        x=crop(idx);l=crop(idx-1);r=crop(idx+1)
        vel.append((x-l).abs().mean(dim=(1,2,3)))
        acc.append((l+r-2*x).abs().mean(dim=(1,2,3)))
        texture.append((x-F.avg_pool2d(x,3,1,1,count_include_pad=False)).abs().mean(dim=(1,2,3)))
    return dict(steps=n,elevation=elev,seam_max=seam,adjacent=percent(torch.cat(vel).cpu().numpy()),acceleration=percent(torch.cat(acc).cpu().numpy()),highpass=percent(torch.cat(texture).cpu().numpy()),velocity=torch.cat(vel).cpu().numpy(),acc=torch.cat(acc).cpu().numpy())
def quality(m,color,te,folder):
    (folder/'verified').mkdir(exist_ok=True)
    score=stats(m,te,folder/'verified',color)
    texture=[]
    for v in te:
        y=draw(m,v,None if color is None else color(v)).clamp(0,1)
        tar=v.gt()[0]
        mask=v.pix[4:5].float()/255
        def hp(x):return x-F.avg_pool2d(x[None],5,1,2,count_include_pad=False)[0]
        a,b=hp(y),hp(tar)
        def mean(x):return float((x*mask).sum()/(mask.sum()*3))
        texture.append([mean(a.abs()),mean(b.abs()),mean((a-b).abs()),mean(a*b)/math.sqrt(max(1e-12,mean(a*a)*mean(b*b)))])
    return dict(**score,mean_detail=np.mean(texture,0),frame_details=texture)
@torch.inference_mode()
def check(run):
    folder=root/'experiments'/run;meta=readj(folder/'metrics.json');fit=meta['arguments']['fit']
    tr=meta['frames'];te=testviews(fit)
    assert set(tr).isdisjoint(int(v.name) for v in te)
    assert sorted(int(v.name) for v in te)==sorted(meta['test'])
    is_ply=not (folder/'field.npz').exists()
    if is_ply:
        m=splat_load(folder/'base.ply');color=None
    else:
        m,k,rad=rad_load(folder/'field.npz');color=lambda v:predict(v,k,rad)
    for key,variable in m.items():assert torch.isfinite(variable).all(),key
    print('checking',run,len(m['xyz']))
    summary=quality(m,color,te,folder)
    showrow(m,folder/'verified.png',color=color,angles=[7.8,47.,83.,126.,184.,232.,280.,338.],h=854,w=220)
    showrow(m,folder/'gaps.png',color=color,angles=[-36,-30,-25,-20,-15,-10,-5,0,5,10],h=670,w=163)
    motion=orbit(m,color)
    print('quality',round(summary['psnr'],4),round(summary['mae'],4),np.round(summary['mean_detail'],5))
    print('motion',np.round([motion['seam_max'],motion['adjacent']['mean'],motion['adjacent']['max'],motion['acceleration']['p95'],motion['acceleration']['max']],6),motion['adjacent']['worst_angles'][:5])
    web=None
    if not is_ply:
        qr=(((rad+.14)*(255./1.28)).round().clamp(0,255)*(1.28/255.))-.14
        web=stats(m,te,None,lambda v:predict(v,k,qr))
        print('web quantized coefficients, CUDA projection',web['psnr'],web['mae'])
    scored=meta['history'][str(meta['selected'])]['psnr']
    assert abs(summary['psnr']-scored)<.012
    assert motion['seam_max']<.002
    writej(folder/'audit.json',dict(run=run,n=meta['n'],train=len(tr),validation=len(te),views=meta['test'],selected=meta['selected'],quality=summary,motion=motion,quantized=web))
if __name__=='__main__':
    for run in sys.argv[1:]:
        check(run);torch.cuda.empty_cache()
