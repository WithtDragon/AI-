"""Reload a candidate, render the final browser coefficients and compare motion against the training kernel."""
from audit import *
from support import weights,predict_smooth
@torch.inference_mode()
def checkweb(run):
    folder=root/'experiments'/run
    meta=readj(folder/'metrics.json')
    sh,P,H=init(meta['arguments']['fit'])
    tr=meta['frames'];te=testviews(meta['arguments']['fit'])
    assert set(tr).isdisjoint(H)
    model,k,rad=rad_load(folder/'field.npz')
    web=(((rad+.14)*(255./1.28)).round().clamp(0,255)*(1.28/255.))-.14
    color=lambda v:predict_smooth(v,k,web)
    dest=folder/'final';dest.mkdir(exist_ok=True)
    full=quality(model,lambda v:predict_smooth(v,k,rad),te,dest)
    compare=stats(model,te,None,color)
    print(run,'full',round(full['psnr'],5),'web code',round(compare['psnr'],5),round(compare['mae'],5),flush=True)
    base=orbit(model,lambda v:predict(v,k,web),elev=13.5)
    motion={}
    for elev in (13.5,20.,28.):
        motion[elev]=orbit(model,color,elev=elev)
        rec=motion[elev]
        print('orbit',elev,'seam',rec['seam_max'],'avg,peak, p95',np.round([rec['adjacent']['mean'],rec['adjacent']['max'],rec['acceleration']['p95']],5),'worst',rec['adjacent']['worst_angles'][:5],flush=True)
    print('baseline at 13.5',np.round([base['adjacent']['mean'],base['adjacent']['max'],base['acceleration']['p95']],5))
    az=sorted(degrees(P[j])[0] for j in tr)
    gap=np.diff(np.r_[az,az[0]+360])
    cover=[dict(lo=float(az[j]%360),hi=float((az[j]+gap[j])%360),width=float(gap[j])) for j in np.argsort(-gap)[:10]]
    writej(dest/'report.json',dict(n=len(model['xyz']),knots=len(k),train=len(tr),held=len(te),held_ids=sorted(H),step=meta['selected'],model=full,quantized=compare,baseline=base,orbits=motion,gaps=cover))
    def row(name,angles,e=13.5,h=896,w=241):
        imgs=[]
        for a in angles:
            v=view_std(a,e,h,w);imgs.append(draw(model,v,rgb=color(v)))
        photo(dest/(name+'.png'),torch.cat(imgs,2))
    row('six',[7.8,57,98,174,235,280],h=936,w=258)
    row('gaps',[-36,-30,-25,-20,-15,-10,-5,0,5,10],h=644,w=152)
    row('outliers',[26,82,147,203,326,358],h=850,w=220)
    row('high',[7.8,57,98,174,235,280],e=28,h=802,w=228)
if __name__=='__main__':
    for run in sys.argv[1:]:
        checkweb(run);torch.cuda.empty_cache()
