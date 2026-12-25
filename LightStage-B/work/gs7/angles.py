"""Compare robust angular support under elevation mismatch without changing any Gaussian."""
from audit import *
def oriented(phi,el,k,g=.79,margin=.238,top=12,sigma=1.84):
    dx=angle_dist(phi,k[:,0])
    r=dx*dx+((el-k[:,1])*g)**2
    order=np.argsort(r)[:top]
    d=r[order[0]]
    ww=np.exp((r[order]-d)*(-.5/(sigma*sigma+margin*d)))
    keep=ww>.0002
    ww=ww[keep]
    return order[keep],ww/ww.sum()
def choose(v,k,rad,params):
    i,w=oriented(v.phi,v.el,k,**params)
    return combine(rad,i,w)
@torch.inference_mode()
def handle(run,params,name):
    folder=root/'experiments'/run
    info=readj(folder/'metrics.json')
    m,k,rad=rad_load(folder/'field.npz')
    te=testviews(info['arguments']['fit'])
    color=lambda v:choose(v,k,rad,params)
    quality=stats(m,te,None,color=color)
    motion=orbit(m,color,elev=13.5)
    showrow(m,folder/(name+'.png'),color=color,angles=[-36,-30,-25,-20,-15,-10,-5,0,5,10],h=680,w=164)
    print(name,'PSNR',round(quality['psnr'],4),'mae',round(quality['mae'],5),'mean, peak and accel p95',np.round([motion['adjacent']['mean'],motion['adjacent']['max'],motion['acceleration']['p95']],5),'worst',motion['adjacent']['worst_angles'][:5])
    writej(folder/(name+'.json'),dict(params=params,quality=quality,motion=motion))
if __name__=='__main__':
    for run in sys.argv[1:]:
        for kw,name in [({'g':.74,'margin':.20},'dir1'),({'g':1.,'margin':.22},'dir2'),({'g':.65,'margin':.30},'dir3')]:
            handle(run,kw,name)
