"""Compare actual browser render buffers with real validation pixels and with CUDA."""
from audit import *
from support import predict_smooth
import hashlib
def file_sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def crop_score(x,ref,mask):
    delta=x.astype(np.float64)-ref.astype(np.float64)
    delta=delta[mask>0]/255.
    return dict(psnr=-10.*math.log10(max(1.e-12,float(np.mean(delta**2)))),mae=float(abs(delta).mean()))
def digest(scores):
    return {k:float(np.mean([s[k] for s in scores])) for k in scores[0]}
def reference_read(path):
    a=cv.imread(str(path),cv.IMREAD_UNCHANGED)
    if a is None:raise FileNotFoundError(path)
    return a
@torch.inference_mode()
def audit_web(run,tag):
    folder=root/'experiments'/run
    bundle=folder/'web'
    cfg=readj(bundle/'config.json')
    fits=readj(folder/'metrics.json')
    sh,P,H=init(fits['arguments']['fit'])
    rendered=root/'webtest'/tag
    m,k,rad=rad_load(folder/'field.npz')
    web=(((rad+.14)*(255./1.28)).round().clamp(0,255)*(1.28/255.))-.14
    measured=[]
    for i in sorted(H):
        v=makeview(i,P[i],sh)
        mask=v.pix[4].cpu().numpy()
        actual=reference_read(rendered/f'raw-{i}.png')
        assert actual.shape[:2]==(v.h,v.w)
        if actual.shape[2]==4:assert actual[:,:,3].min()==255
        a=actual[:,:,2::-1]
        model=draw(m,v,rgb=predict_smooth(v,k,web)).clamp(0,1).mul(255).round().byte().permute(1,2,0).cpu().numpy()
        real=v.pix[:3].permute(1,2,0).cpu().numpy()
        measured.append(dict(id=i,real=crop_score(a,real,mask),cuda=crop_score(a,model,mask)))
    avg_real=digest([z['real'] for z in measured]);avg_cuda=digest([z['cuda'] for z in measured])
    print('WebGL vs measured',avg_real,'vs quantized CUDA',avg_cuda)
    print('worst camera',sorted([(round(x['real']['psnr'],2),x['id']) for x in measured])[:6])
    a=reference_read(rendered/'az-0.png');b=reference_read(rendered/'az-360.png')
    seam=abs(a.astype(np.int16)-b)
    positions=sorted(rendered.glob('az-*.png'))
    assert len(positions)==12
    duplicates=len(set(file_sha(p) for p in positions))
    print('seam',float(seam.mean()),int(seam.max()),'distinct raw PNG hashes',duplicates)
    assert avg_real['psnr']>26. and avg_cuda['psnr']>40.
    assert seam.mean()<.004 and duplicates>=11
    path=(out if tag=='final' else root/'previews')/'LightStage_360.html'
    writej(rendered/'validation.json',dict(html=file_sha(path),run=run,mean_against_real=avg_real,mean_against_cuda=avg_cuda,orbit_seam_abs_mean_u8=seam.mean(),orbit_seam_abs_max_u8=int(seam.max()),frame_count=len(positions),unique_hashes=duplicates,held=measured))
if __name__=='__main__':audit_web(sys.argv[1],sys.argv[2])
