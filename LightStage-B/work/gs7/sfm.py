"""Conventional reconstruction check. Only the bottle and seat can define turntable motion."""
from base import *
import pycolmap as c, time, argparse
pa=argparse.ArgumentParser()
pa.add_argument('--clip',default='chair')
pa.add_argument('--limit',type=int,default=901)
pa.add_argument('--skip',type=int,default=6)
pa.add_argument('--experiment',default='main')
pa.add_argument('--bottle',action='store_true')
pa.add_argument('--start',type=int,default=0)
args=pa.parse_args()
folder=root/'experiments'/args.experiment
images=folder/'images'; masks=folder/'masks'; db=folder/'database.db'; sparse=folder/'sparse'
for f in (images,masks,sparse): f.mkdir(exist_ok=True,parents=True)
bounds={}
for i in range(args.start,args.limit,args.skip):
    filename=f'{i:04d}.png'; im=read(i,args.clip); mask,r=rough(im)
    x,y,w,h=map(int,r)
    bounds[i]=[x,y,w,h]
    if h<360 or w<70:continue
    mask=cv.erode(mask,cv.getStructuringElement(cv.MORPH_ELLIPSE,(5,5)))
    if not args.bottle:
        # Conservative interior of chair, omit top of background.
        mask[max(805,y+h-100):1190,94:626]=255
    if not (images/filename).exists():__import__("shutil").copyfile(root/args.clip/filename,images/filename)
    cv.imwrite(str(masks/(filename+'.png')),mask)
writej(folder/'boxes.json',bounds)
if not db.exists():
    r=c.ImageReaderOptions()
    r.mask_path=masks
    r.camera_model='SIMPLE_PINHOLE'
    r.camera_params='960,360,640'
    e=c.FeatureExtractionOptions()
    e.num_threads=5
    e.sift.peak_threshold=0.0032
    e.sift.max_num_features=4096
    c.extract_features(db,images,camera_mode=c.CameraMode.SINGLE,reader_options=r,extraction_options=e,device=c.Device.cpu)
    m=c.FeatureMatchingOptions();m.num_threads=5
    a=c.SequentialPairingOptions();a.overlap=10;a.num_threads=4
    c.match_sequential(db,matching_options=m,pairing_options=a,device=c.Device.cpu)
op=c.IncrementalPipelineOptions(); op.num_threads=5;op.random_seed=12
op.mapper.init_min_num_inliers=39;op.mapper.init_min_tri_angle=8;op.min_num_matches=13
op.mapper.abs_pose_min_num_inliers=19
op.ba_refine_extra_params=False
op.min_model_size=6;op.max_num_models=8
op.ba_local_max_num_iterations=25;op.ba_global_max_num_iterations=45
recs=c.incremental_mapping(db,images,sparse,options=op)
report={}
for k,r in recs.items():
    shots={}
    for id,im in r.images.items():
        if im.has_pose:shots[im.name]=im.cam_from_world().matrix().tolist()
    report[k]=dict(cameras=sorted(shots),n=len(shots),points=r.num_points3D(),error=r.compute_mean_reprojection_error(),intrinsics=str(list(r.cameras.values())),shot=shots)
    print('RESULT',k,len(shots),r.num_points3D(),report[k]['intrinsics'],sorted(shots)[::5],flush=True)
writej(folder/'report.json',report)
