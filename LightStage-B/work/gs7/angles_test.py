"""Check a bottle on the turntable, lights held still. Never resaves an existing scene."""
import sys,argparse,json,bpy
from pathlib import Path
from mathutils import Matrix
from math import radians
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
from physical import eye
args=argparse.ArgumentParser()
args.add_argument('source',type=Path)
args.add_argument('folder',type=Path)
args.add_argument('--height',type=int,default=880)
args.add_argument('--samples',type=int,default=72)
args.add_argument('--front',action='store_true')
a=args.parse_args(sys.argv[sys.argv.index('--')+1:])
bpy.ops.wm.open_mainfile(filepath=str(a.source.resolve()),load_ui=False,use_scripts=False)
sc=bpy.context.scene
assert sc.render.engine=='CYCLES'
prefs=bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type='OPTIX';prefs.refresh_devices()
    for d in prefs.devices:d.use=d.type=='OPTIX'
    sc.cycles.device='GPU' if any(d.type=='OPTIX' for d in prefs.devices) else 'CPU'
except Exception:sc.cycles.device='CPU'
parts=[ob for ob in sc.objects if ob.type=='MESH' and ob.name[:2].isdigit() and ob.name[2]==' ']
assert len(parts)==13 and all(not ob.parent for ob in parts)
base=[ob.matrix_world.copy() for ob in parts]
sc.render.resolution_y=a.height;sc.render.resolution_x=round(.6816*a.height)
sc.cycles.samples=a.samples;sc.render.use_persistent_data=True
a.folder.mkdir(exist_ok=True,parents=True)
meta={}
for name,angle,elev,frame,scale in [('Front',6.5,12,1227,1.),('Side',76.06,10.33,1041,1.),('Back',181.54,23.41,512,.983)]:
    if name=='Front' and not a.front:continue
    mat=Matrix.Rotation(radians(6.5-angle),4,'Z')
    for ob,m in zip(parts,base):ob.matrix_world=mat@m
    eye(sc.camera,6.5,elev);sc.camera.data.lens=49*scale
    bpy.context.view_layer.update()
    f=a.folder/(name+'.png');sc.render.filepath=str(f.resolve())
    bpy.ops.render.render(write_still=True)
    print(name,frame,'rendered',flush=True)
    meta[name]=dict(frame=frame,azimuth=angle,elevation=elev,objectZ=6.5-angle,light='fixed studio',dimensions=[sc.render.resolution_x,a.height])
    (a.folder/'chair_angles.json').write_text(json.dumps(meta,indent=2),'utf8')
