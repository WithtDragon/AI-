"""Interoperable multi-depth baseline. Internal samples are latent appearance supports, not measured geometry."""
from learn import *
def inner(sh,m0,num,seed):
    rng=np.random.default_rng(seed)
    a=rng.uniform(-np.pi,np.pi,num)
    r=np.sqrt(rng.uniform(size=num))*.943
    # More support in the middle, without drawing a tube or inserting assumed materials.
    r[:num//6]*=.34
    u,v=np.sin(a),-np.cos(a)
    z=rng.uniform(-4.82,sh[3]-.145,num)
    xyz=np.stack([sh[0]*r*u,sh[1]*r*v,z],1)
    normal=normalize(np.stack([u,v,np.zeros_like(a)],1))
    quat=Rotation.random(num,random_state=rng).as_quat()[:,[3,0,1,2]]
    size=np.full((num,3),.0205)
    size[:num//6]*=.735
    size[:,2]*=.82
    return {key:torch.cat([m0[key],C(x)],0).contiguous() for key,x in [('xyz',xyz),('normal',normal),('rot',quat),('scales',size)]}
def start_alpha(m0,n):
    z=m0['xyz'][:,2:3]
    m0['alpha'][:n]=torch.where((z[:n]>-4.82)&(z[:n]<2.95),.375,.89)
    m0['alpha'][n:]=.068
def optimize():
    pa=argparse.ArgumentParser()
    pa.add_argument('--fit',default='fit3.json')
    pa.add_argument('--run',default='base')
    pa.add_argument('--steps',type=int,default=2100)
    pa.add_argument('--pitch',type=float,default=.0175)
    pa.add_argument('--skip',type=int,default=1)
    pa.add_argument('--seed',type=int,default=735)
    pa.add_argument('--every',type=int,default=500)
    pa.add_argument('--inside',type=int,default=86000)
    args=pa.parse_args()
    folder=root/'experiments'/args.run
    folder.mkdir(exist_ok=True,parents=True)
    clk=time.time()
    torch.manual_seed(args.seed);np.random.seed(args.seed)
    print('DEVICE',torch.cuda.get_device_name(),torch.cuda.mem_get_info(),'run',args)
    sh,tr,te=inputs(args.fit,args.skip)
    print('views',len(tr),len(te),'shape',sh,'time',round(time.time()-clk))
    m0=samples(sh,args.pitch,seed=args.seed)
    surface=len(m0['xyz'])
    m0=inner(sh,m0,args.inside,args.seed)
    print('gaussians',len(m0['xyz']),surface,args.inside)
    initialize(m0,tr)
    start_alpha(m0,surface)
    limit=torch.full_like(m0['alpha'],args.pitch*1.12);limit[surface:]=.087
    print('initialized',round(time.time()-clk),torch.cuda.mem_get_info())
    report=dict(frames=[v.name for v in tr],test=[v.name for v in te],n=len(m0['xyz']),arguments=vars(args),device=torch.cuda.get_device_name(),history={})
    report['history'][0]=stats(m0,te,None)
    writej(folder/'metrics.json',report)
    showrow(m0,folder/'0000.png')
    params=dict(xyz=torch.zeros_like(m0['xyz']),logs=torch.zeros_like(m0['scales']),rot=m0['rot'].clone(),sh=m0['sh'].clone(),logit=torch.logit(m0['alpha']))
    rates={'xyz':.015,'logs':.0054,'rot':.0031,'sh':.0072,'logit':.016}
    opt=torch.optim.Adam([dict(name=k,params=[v.requires_grad_()],lr=rates[k]) for k,v in params.items()],betas=(.9,.995),eps=1.e-10,fused=True)
    def pack():
        z=params['xyz'].tanh()*limit
        return dict(xyz=m0['xyz']+z,normal=m0['normal'],scales=m0['scales']*(params['logs'].clamp(-1.2,.75)).exp(),rot=F.normalize(params['rot'],dim=1),sh=params['sh'],alpha=params['logit'].sigmoid())
    losses=[];best=-1
    pool=np.random.choice(len(tr),size=args.steps,p=distrib(tr))
    for n,i in enumerate(pool,1):
        cam=tr[i]
        opt.zero_grad(set_to_none=True)
        progress=n/args.steps
        for g in opt.param_groups:
            mult=1. if g['name']=='sh' or n>85 else 0.
            g['lr']=rates[g['name']]*mult*(.05+.95*(.5+.5*math.cos(math.pi*progress)))
        m=pack()
        y=draw(m,cam)
        loss=metric(y,cam)
        penalty=(params['xyz'].square().mean()*.0015+params['logs'].square().mean()*.00055+(params['rot']-m0['rot']).square().mean()*.0035+params['sh'][:,1:].square().mean()*.001)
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
