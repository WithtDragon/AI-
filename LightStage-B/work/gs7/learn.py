"""Learn per-product 3D Gaussians from posed real video frames.
No source pixels are used at render time. This is appearance capture, not inverse optics."""
from gauss import *
def metric(im,v):
    ref,mask=v.gt()
    wt=(mask*(v.pix[4:5].float()/255*.795+.2)+.047).detach()
    target=ref*mask+v.bg[:,None,None]*(1-mask)
    d=im-target
    l1=(((d*d+1.e-5).sqrt())*wt).sum()/(3*wt.sum())
    if min(im.shape[1:])<30:return l1
    # signed high-frequency differences protect the printed artwork
    scaled=torch.cat([target,im],0)[None]
    box=F.avg_pool2d(scaled,5,stride=1,padding=2,count_include_pad=False)[0]
    detail=(d-(box[3:]-box[:3])).abs()
    return l1+(.41*detail*wt).sum()/(3*wt.sum())
def distrib(tr):
    a=np.array([v.phi for v in tr])
    density=(np.exp(-.5*((a[:,None]-a+180)%360-180)**2/4.**2)).sum(1)
    sharp=np.array([v.sharp for v in tr])
    w=(1./density**.7)*np.clip(sharp/np.median(sharp),.32,1.75)**1.25
    w*=np.array([.68 if v.name>=2000 else 1. for v in tr])
    return w/w.sum()
def stats(m,te,fn,color=None):
    res=evaluate(m,te,fn,color)
    return dict(psnr=np.mean([r['psnr'] for r in res]),mae=np.mean([r['mae'] for r in res]),frames=res)
def optimize():
    pa=argparse.ArgumentParser()
    pa.add_argument('--fit',default='fit3.json')
    pa.add_argument('--run',default='base')
    pa.add_argument('--steps',type=int,default=2100)
    pa.add_argument('--pitch',type=float,default=.0175)
    pa.add_argument('--skip',type=int,default=1)
    pa.add_argument('--seed',type=int,default=735)
    pa.add_argument('--every',type=int,default=500)
    args=pa.parse_args()
    folder=root/'experiments'/args.run
    folder.mkdir(exist_ok=True,parents=True)
    clk=time.time()
    torch.manual_seed(args.seed);np.random.seed(args.seed)
    print('DEVICE',torch.cuda.get_device_name(),torch.cuda.mem_get_info(),'run',args)
    sh,tr,te=inputs(args.fit,args.skip)
    print('views',len(tr),len(te),'shape',sh,'time',round(time.time()-clk))
    m0=samples(sh,args.pitch,seed=args.seed)
    print('gaussians',len(m0['xyz']))
    initialize(m0,tr)
    print('initialized',round(time.time()-clk),torch.cuda.mem_get_info())
    report=dict(frames=[v.name for v in tr],test=[v.name for v in te],n=len(m0['xyz']),arguments=vars(args),device=torch.cuda.get_device_name(),history={})
    report['history'][0]=stats(m0,te,None)
    writej(folder/'metrics.json',report)
    showrow(m0,folder/'0000.png')
    params=dict(xyz=torch.zeros_like(m0['xyz']),logs=torch.zeros_like(m0['scales']),rot=m0['rot'].clone(),sh=m0['sh'].clone(),logit=torch.logit(m0['alpha']))
    rates={'xyz':.028,'logs':.007,'rot':.0045,'sh':.013,'logit':.013}
    opt=torch.optim.Adam([dict(name=k,params=[v.requires_grad_()],lr=rates[k]) for k,v in params.items()],betas=(.9,.995),eps=1.e-10,fused=True)
    def pack():
        z=params['xyz'].tanh()*args.pitch*1.25
        return dict(xyz=m0['xyz']+z,normal=m0['normal'],scales=m0['scales']*(params['logs'].clamp(-1.2,.75)).exp(),rot=F.normalize(params['rot'],dim=1),sh=params['sh'],alpha=params['logit'].sigmoid())
    losses=[];best=-1
    pool=np.random.choice(len(tr),size=args.steps,p=distrib(tr))
    for n,i in enumerate(pool,1):
        cam=tr[i]
        opt.zero_grad(set_to_none=True)
        progress=n/args.steps
        for g in opt.param_groups:
            mult=1. if g['name']=='sh' or n>85 else 0.
            g['lr']=rates[g['name']]*mult*(.11+.89*(.5+.5*math.cos(math.pi*progress)))
        m=pack()
        y=draw(m,cam)
        loss=metric(y,cam)
        penalty=(params['xyz'].square().mean()*.0015+params['logs'].square().mean()*.00055+(params['rot']-m0['rot']).square().mean()*.0035+params['sh'][:,1:].square().mean()*.00028)
        (loss+penalty).backward()
        opt.step()
        losses.append(loss.detach())
        if n%125==0 or n in (1,10,30):
            val=float(torch.stack(losses).mean());losses=[]
            if not np.isfinite(val): raise ValueError('non-finite')
            print('Step',n,'L1+detail',round(val,5),'elapsed',round(time.time()-clk,1),'peak',round(torch.cuda.max_memory_allocated()/1.e9,2),flush=True)
        if n%args.every==0 or n==args.steps or n==90:
            with torch.no_grad():
                m=pack()
                if n==args.steps:(folder/'checks').mkdir(exist_ok=True)
                stat=stats(m,te,folder/'checks' if n==args.steps else None)
                report['history'][n]=stat
                print(n,'validation',stat['psnr'],'mae',stat['mae'])
                showrow(m,folder/f'{n:04d}.png')
                if stat['psnr']>best:
                    best=stat['psnr'];report['selected']=n;splat_save(folder/'base.ply',m)
                report['seconds']=time.time()-clk
                writej(folder/'metrics.json',report)
    print('Finished',time.time()-clk,'s')
if __name__=='__main__':optimize()
