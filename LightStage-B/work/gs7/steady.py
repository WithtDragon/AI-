"""Tether the directional residual to the initial observations, especially in sparse regions."""
from finer import *
def train():
    pa=argparse.ArgumentParser()
    pa.add_argument('--fit',default='fit3.json')
    pa.add_argument('--run',default='rad')
    pa.add_argument('--steps',type=int,default=4500)
    pa.add_argument('--pitch',type=float,default=.012)
    pa.add_argument('--skip',type=int,default=1)
    pa.add_argument('--seed',type=int,default=735)
    pa.add_argument('--every',type=int,default=750)
    pa.add_argument('--step',type=float,default=3.55)
    pa.add_argument('--reg',type=float,default=.24)
    args=pa.parse_args()
    folder=root/'experiments'/args.run
    folder.mkdir(exist_ok=True,parents=True)
    clk=time.time()
    torch.manual_seed(args.seed);np.random.seed(args.seed)
    sh,tr,te=inputs(args.fit,args.skip)
    k=knots(tr,args.step)
    for v in tr+te:prep(v,k)
    print('views',len(tr),len(te),'shape',sh,'time',round(time.time()-clk),'knots',len(k),flush=True)
    m0=samples(sh,args.pitch,seed=args.seed)
    print('gaussians',len(m0['xyz']))
    rad=seed(m0,tr,k)
    observed=[r.detach().clone() for r in rad]
    print('initialized',round(time.time()-clk),torch.cuda.mem_get_info())
    report=dict(frames=[v.name for v in tr],test=[v.name for v in te],n=len(m0['xyz']),arguments=vars(args),device=torch.cuda.get_device_name(),history={},basis=k)
    color=lambda v:predict(v,k,rad)
    report['history'][0]=stats(m0,te,None,color)
    print('initialized validation',report['history'][0]['psnr'])
    writej(folder/'metrics.json',report)
    showrow(m0,folder/'0000.png',color=color)
    params=dict(xyz=torch.zeros_like(m0['xyz']),logs=torch.zeros_like(m0['scales']),rot=m0['rot'].clone(),logit=torch.logit(m0['alpha']))
    rates={'xyz':.0105,'logs':.0028,'rot':.0017,'coeff':.00385,'logit':.0068}
    groups=[dict(name=k0,params=[v.requires_grad_()],lr=rates[k0]) for k0,v in params.items()]
    groups.append(dict(name='coeff',params=[r.requires_grad_() for r in rad],lr=rates['coeff']))
    opt=torch.optim.Adam(groups,betas=(.86,.996),eps=1.e-9,fused=True)
    def pack():
        return dict(xyz=m0['xyz']+params['xyz'].tanh()*args.pitch*.96,normal=m0['normal'],
               scales=m0['scales']*params['logs'].clamp(-.84,.66).exp(),rot=F.normalize(params['rot'],dim=1),alpha=params['logit'].sigmoid())
    losses=[];best=-1
    pool=np.random.choice(len(tr),size=args.steps,p=distrib(tr))
    for n,i in enumerate(pool,1):
        cam=tr[i]
        opt.zero_grad(set_to_none=True)
        progress=n/args.steps
        for g in opt.param_groups:
            mult=1. if g['name']=='coeff' or n>150 else 0.
            g['lr']=rates[g['name']]*mult*(.09+.91*(.5+.5*math.cos(math.pi*progress)))
        m=pack()
        rgb=combine(rad,cam.ids,cam.wx)
        y=draw(m,cam,rgb=rgb)
        loss=metric(y,cam)
        penalty=(params['xyz'].square().mean()*.002+params['logs'].square().mean()*.00095+(params['rot']-m0['rot']).square().mean()*.0025)
        for j,w in zip(cam.ids[:4],cam.wx[:4]):
            penalty=penalty+(rad[j]-observed[j]).square().mean()*(args.reg*math.sqrt(w))
        (loss+penalty).backward()
        opt.step()
        losses.append(loss.detach())
        if n%200==0 or n in (1,10,50):
            val=float(torch.stack(losses).mean());losses=[]
            if not np.isfinite(val):raise ValueError('non-finite')
            print('Step',n,round(val,5),'elapsed',round(time.time()-clk,1),'peak',round(torch.cuda.max_memory_allocated()/1.e9,2),flush=True)
        if n%args.every==0 or n==args.steps or n==120:
            with torch.no_grad():
                m=pack()
                if n==args.steps:(folder/'checks').mkdir(exist_ok=True)
                stat=stats(m,te,folder/'checks' if n==args.steps else None,color)
                report['history'][n]=stat
                print(n,'validation',stat['psnr'],'mae',stat['mae'],flush=True)
                showrow(m,folder/f'{n:04d}.png',color=color)
                if stat['psnr']>best:
                    best=stat['psnr'];report['selected']=n;rad_save(folder,m,k,rad)
                report['seconds']=time.time()-clk
                writej(folder/'metrics.json',report)
    print('Finished',time.time()-clk,'s')
if __name__=='__main__':train()
