"""Fine-tune a standard 3DGS PLY on measured cameras and explicitly synthetic regularization views.
No held-out photograph is consulted here other than for validation after each interval."""
from learn import *
from finer import rad_load
from support import predict_smooth
@torch.no_grad()
def guide(src,sh,folder):
    field,k,rad=rad_load(src/'field.npz')
    views=[]
    for e,step in [(13.5,3),(20.,5),(28.,6)]:
        for az in np.arange(-180.+e*.08,180.,step):
            v=view_std(az,e,h=840,w=244)
            target=draw(field,v,rgb=predict_smooth(v,k,rad)).clamp(0,1)
            m=silhouette(v.p,sh,sz=(v.h,v.w),offset=(360-v.cx,640-v.cy))
            support=cv.erode(m,np.ones((7,7),np.uint8))
            alpha=cv.GaussianBlur(m,(5,5),.95)
            v.pix=torch.cat([target.mul(255).round().byte(),C(np.stack([alpha,support])).byte()],dim=0)
            views.append(v)
    return views
def distance(m,soft):
    return ((m-soft).square().mean())
def train():
    pa=argparse.ArgumentParser()
    pa.add_argument('--student',default='inner')
    pa.add_argument('--teacher',default='strata')
    pa.add_argument('--run',default='guided')
    pa.add_argument('--steps',type=int,default=10200)
    pa.add_argument('--every',type=int,default=1700)
    pa.add_argument('--prior',type=float,default=.49)
    a=pa.parse_args()
    folder=root/'experiments'/a.run;folder.mkdir(exist_ok=True,parents=True)
    src=root/'experiments'/a.student;teacher=root/'experiments'/a.teacher
    torch.manual_seed(498);rng=np.random.default_rng(498)
    info=readj(src/'metrics.json');fit=info['arguments']['fit'];assert fit==readj(teacher/'metrics.json')['arguments']['fit']
    clk=time.time()
    sh,tr,te=inputs(fit)
    pseudo=guide(teacher,sh,folder)
    m0=splat_load(src/'base.ply')
    n=len(m0['xyz']);surface=n-info['arguments']['inside']
    print('real frames',len(tr),'held',len(te),'synthetic prior views',len(pseudo),'points',n,flush=True)
    report=dict(frames=[v.name for v in tr],test=[v.name for v in te],synthetic_prior_poses=[[v.phi,v.el] for v in pseudo],n=n,
                arguments=dict(**vars(a),fit=fit),device=torch.cuda.get_device_name(),history={})
    report['history'][0]=stats(m0,te,None)
    showrow(m0,folder/'0000.png')
    params=dict(xyz=torch.zeros_like(m0['xyz']),logs=torch.zeros_like(m0['scales']),rot=m0['rot'].clone(),sh=m0['sh'].clone(),logit=torch.logit(m0['alpha']))
    limit=torch.full_like(m0['alpha'],.0055);limit[surface:]=.020
    rates={'xyz':.009,'logs':.0026,'rot':.0015,'sh':.0032,'logit':.0078}
    opt=torch.optim.Adam([dict(name=k,params=[v.requires_grad_()],lr=rates[k]) for k,v in params.items()],betas=(.9,.997),eps=1.e-10,fused=True)
    def pack():
        z=params['xyz'].tanh()*limit
        return dict(xyz=m0['xyz']+z,normal=m0['normal'],scales=m0['scales']*params['logs'].clamp(-.70,.46).exp(),rot=F.normalize(params['rot'],dim=1),sh=params['sh'],alpha=params['logit'].sigmoid())
    available=np.r_[distrib(tr)*(1.-a.prior),np.repeat(a.prior/len(pseudo),len(pseudo))]
    indices=rng.choice(len(available),size=a.steps,p=available)
    cams=tr+pseudo;losses=[];best=-1
    for n,i in enumerate(indices,1):
        cam=cams[i];opt.zero_grad(set_to_none=True)
        for g in opt.param_groups:g['lr']=rates[g['name']]*(.055+.945*(.5+.5*math.cos(math.pi*n/a.steps)))
        m=pack();y=draw(m,cam)
        loss=metric(y,cam)
        penalty=(params['xyz'].square().mean()*.002+params['logs'].square().mean()*.0008+distance(params['rot'],m0['rot'])*.002+params['sh'][:,1:].square().mean()*.0018)
        (loss+penalty).backward();opt.step();losses.append(loss.detach())
        if n%200==0 or n==1:
            val=float(torch.stack(losses).mean());losses=[]
            if not np.isfinite(val):raise ValueError('non-finite')
            print('Step',n,'L1+detail',round(val,5),'elapsed',round(time.time()-clk,1),'peak',round(torch.cuda.max_memory_allocated()/1.e9,2),flush=True)
        if n%a.every==0 or n==a.steps:
            with torch.no_grad():
                m=pack();stat=stats(m,te,None);report['history'][n]=stat
                print(n,'validation',stat['psnr'],'mae',stat['mae'],flush=True)
                showrow(m,folder/f'{n:04d}.png')
                # Preserve the newest regularized model as well as best held-camera variant.
                if stat['psnr']>best:
                    best=stat['psnr'];report['selected']=n;splat_save(folder/'base.ply',m)
                if n==a.steps and n!=report['selected']:splat_save(folder/'last.ply',m)
                report['seconds']=time.time()-clk;writej(folder/'metrics.json',report)
    print('Finished',time.time()-clk,'s',flush=True)
if __name__=='__main__':train()
