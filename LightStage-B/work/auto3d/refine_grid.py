"""Adaptive signed field evaluation in floating-point world coordinates.
Takes one object's latent tokens from the official VAE decoder. Marching Cubes stays in the model's pipeline.
"""
class RefinedField:
    def __init__(self,report):self.report=report
    def __call__(self,latents,geo_decoder,*,bounds=1.01,octree_resolution=320,mc_level=0.,num_chunks=6000,**kw):
        import torch
        import torch.nn.functional as F
        assert latents.size(0)==1 and isinstance(bounds,float)
        n=int(octree_resolution)
        assert 64<=n<=512
        levels=[n]
        while levels[0]>=140 and levels[0]%2==0:levels.insert(0,levels[0]//2)
        device=latents.device
        grid=None
        for li,n in enumerate(levels):
            side=n+1
            if grid is None:
                ix=torch.arange(side**3,device=device)
                grid=torch.empty((1,1,side,side,side),device=device,dtype=torch.float32)
            else:
                old=grid
                g=old-mc_level
                edge=(F.max_pool3d(g,3,1,1)>=0)&(F.max_pool3d(-g,3,1,1)>=0)
                # Evaluate every child near a coarse zero crossing and near low-confidence cells.
                near=F.max_pool3d((edge | (g.abs()<.32)).float(),3,1,1)
                grid=F.interpolate(old,size=(side,)*3,mode='trilinear',align_corners=True)
                ix=torch.nonzero(F.interpolate(near,size=(side,)*3,mode='nearest').flatten()>.25).flatten()
                del g,near,edge,old
                if ix.numel()==0:raise ValueError('没有找到等值面，请换清晰的产品照片。')
            print('EVAL',n,ix.numel(),flush=True)
            for k in range(0,ix.numel(),num_chunks):
                ids=ix[k:k+num_chunks]
                ijk=torch.stack([ids//(side*side),(ids//side)%side,ids%side],dim=-1)
                xyz=ijk.float()*(2.*bounds/n)-bounds
                q=geo_decoder(queries=xyz.to(latents.dtype).unsqueeze(0),latents=latents)
                grid.view(-1)[ids]=q.reshape(-1).float()
            if not torch.isfinite(grid).all():raise ArithmeticError('Non-finite signed field')
            print('RANGE',n,round(grid.min().item(),3),round(grid.max().item(),3),flush=True)
            self.report('decode',round(.78+.15*(li+1)/len(levels),4))
        return grid[:,0]
