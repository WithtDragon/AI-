"""Local Hunyuan3D-2mv client. Uses Tencent's intact model, Flow Matching pipeline and MC extractor.
Each large module is loaded only in its inference phase. No user images, prompts, or geometry are sent anywhere.
"""
from local_env import *
import argparse,hashlib,gc,time,types,importlib.machinery
from verify_mv import verify
import numpy as np
from PIL import Image
def run(directory,output,names,steps=36,res=320,seed=426,guidance=5.,skip_sha=False):
    start=time.monotonic()
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    def emit(word,value):
        elapsed=round(time.monotonic()-start,2)
        print('STAGE',word,value,elapsed,flush=True)
        write_json(output/'progress.json',dict(stage=word,value=value,elapsed=elapsed))
    emit('verify',.01)
    verify(full=not skip_sha)
    import torch,yaml,trimesh
    from safetensors import safe_open
    from accelerate import init_empty_weights
    if not torch.cuda.is_available():raise RuntimeError("未发现 CUDA。请检查 RTX 显卡和驱动。")
    torch.set_num_threads(4)
    torch.cuda.reset_peak_memory_stats()
    print('GPU',torch.cuda.get_device_name(),list(map(lambda b:round(b/(1024**3),3),torch.cuda.mem_get_info())),flush=True)
    # Use the official implementation without loading optional MeshLab post-processing and texturing.
    import hy3dgen
    pkg='hy3dgen.shapegen'
    path=BASE/'vendor'/'hy3dgen'/'shapegen'
    ns=types.ModuleType(pkg)
    ns.__path__=[str(path)];ns.__package__=pkg
    ns.__spec__=importlib.machinery.ModuleSpec(pkg,loader=None,is_package=True)
    ns.__spec__.submodule_search_locations=ns.__path__
    sys.modules[pkg]=ns;hy3dgen.shapegen=ns
    from hy3dgen.shapegen.pipelines import Hunyuan3DDiTFlowMatchingPipeline,instantiate_from_config
    config=yaml.safe_load((BASE/'models/config.yaml').read_text(encoding='utf8'))
    stats={}
    dtype=torch.float16
    def mod(kind,device):
        with init_empty_weights():
            m=instantiate_from_config(config[kind])
        if kind=='vae':
            # The 2mv weights contain only the decoder. Do not allocate an untrained encoder.
            del m.encoder,m.pre_kl
        with safe_open(str(BASE/'models/mv.safetensors'),framework='pt',device='cpu') as f:
            sd={}
            for key in f.keys():
                if key.startswith(kind+'.'):
                    w=f.get_tensor(key)
                    sd[key[len(kind)+1:]]=w.to(device=device,dtype=dtype if w.is_floating_point() else w.dtype)
            m.load_state_dict(sd,strict=True,assign=True)
        m.to(device=device,dtype=dtype).eval()
        stats[kind]=sum(x.numel() for x in m.parameters())
        assert all(not x.is_meta for x in m.parameters())
        print('MODULE',kind,stats[kind],round(torch.cuda.memory_allocated()/2**20,1),'MiB',flush=True)
        return m
    def free():
        gc.collect();torch.cuda.empty_cache()
    class StagedFlow(Hunyuan3DDiTFlowMatchingPipeline):
        def encode_cond(self,*args,**kwargs):
            emit('vision',.13)
            self.conditioner=mod('conditioner','cuda')
            # Each image is embedded independently by the same frozen DINO.
            # Stage views individually so a 4-image job fits on laptop GPUs.
            enc=self.conditioner.main_image_encoder
            native_forward=enc.model.forward
            def one_image(image,*a,**k):
                if image.size(0)==1:return native_forward(image,*a,**k)
                pieces=[native_forward(piece,*a,**k).last_hidden_state for piece in image.split(1,dim=0)]
                return types.SimpleNamespace(last_hidden_state=torch.cat(pieces,dim=0))
            enc.model.forward=one_image
            try:
                res=super().encode_cond(*args,**kwargs)
            finally:
                enc.model.forward=native_forward
                del enc,native_forward,one_image
            self.conditioner=None;free()
            emit('shape',.22)
            self.model=mod('model','cuda')
            return res
        def _export(self,latents,*args,**kwargs):
            if not torch.isfinite(latents).all():raise ArithmeticError('Unstable latent')
            emit('decode',.78)
            np.save(output/"latents.npy",latents.detach().cpu().numpy(),allow_pickle=False)
            self.model=None;free()
            self.vae.to('cuda')
            from refine_grid import RefinedField
            self.vae.volume_decoder=RefinedField(emit)
            return super()._export(latents,*args,**kwargs)
    emit('load',.08)
    images={}
    for name in names:
        if name not in DIRECTIONS:raise ValueError('Unknown view')
        im=Image.open(Path(directory)/(name+'.png')).convert('RGBA')
        if not im.getbbox():raise ValueError('Empty foreground')
        images[name]=im
    if 'front' not in images:raise ValueError('需要一张正面照片')
    def notify(i,t,outputs):
        if (i+1)%4==0 or i==steps-1:emit('sample',round(.25+.51*(i+1)/steps,3))
    with torch.inference_mode():
        pipe=StagedFlow(vae=mod('vae','cpu'),model=torch.nn.Identity(),conditioner=torch.nn.Identity(),
             image_processor=instantiate_from_config(config['image_processor']),scheduler=instantiate_from_config(config['scheduler']),device='cpu',dtype=dtype)
        pipe.device=torch.device('cuda')
        mesh=pipe(image=images,num_inference_steps=steps,octree_resolution=res,num_chunks=4080,
                  guidance_scale=guidance,enable_pbar=False,generator=torch.Generator(device='cuda').manual_seed(seed),
                  callback=notify,callback_steps=1)[0]
    emit('export',.95)
    if mesh is None or len(mesh.faces)<50 or not np.isfinite(mesh.vertices).all():raise ValueError('建模没有得到有效网格，请检查主体分割')
    seedfile=output/'Hunyuan_raw.glb'
    mesh.export(seedfile,include_normals=True)
    np.savez_compressed(output/'geometry.npz',v=mesh.vertices.astype('float32'),f=mesh.faces.astype('int32'))
    reloaded=trimesh.load(seedfile,force='mesh',process=False)
    if len(reloaded.faces)!=len(mesh.faces):raise ValueError('GLB round-trip failed')
    summary=dict(engine='Tencent Hunyuan3D-2mv',revision=json.loads((BASE/'weights.json').read_bytes())['repository'],
        weights='hunyuan3d-dit-v2-mv/model.fp16.safetensors',params=stats,views=list(images),steps=steps,resolution=res,guidance=guidance,seed=seed,vision_batch_size=1,field_chunk=4080,
        device=torch.cuda.get_device_name(),torch_peak_MiB=round(torch.cuda.max_memory_allocated()/2**20),reserved_MiB=round(torch.cuda.max_memory_reserved()/2**20),
        elapsed=round(time.monotonic()-start,2),vertices=len(mesh.vertices),faces=len(mesh.faces),bounds=mesh.bounds.tolist(),
        watertight=bool(mesh.is_watertight),export_sha256=hashlib.sha256(seedfile.read_bytes()).hexdigest())
    write_json(output/'geometry.json',summary);print('RESULT',json.dumps(summary),flush=True)
    emit('assembled',1.)
    return summary
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('directory',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--views',nargs='+',choices=DIRECTIONS,default=['front','left','back'])
    p.add_argument('--steps',type=int,default=36);p.add_argument('--resolution',type=int,default=320)
    p.add_argument('--guidance',type=float,default=5.);p.add_argument('--seed',type=int,default=426)
    p.add_argument('--verified',action='store_true')
    a=p.parse_args()
    run(a.directory,a.output,a.views,a.steps,a.resolution,a.seed,a.guidance,a.verified)
