"""Headless QA. No embedded Python is executed in a saved Blender file."""
import bpy,bmesh,sys,math,json,hashlib,argparse
from mathutils.bvhtree import BVHTree
from pathlib import Path
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
p=argparse.ArgumentParser();p.add_argument('scene',type=Path)
p.add_argument('--out',type=Path);p.add_argument('--height',type=int,default=970)
p.add_argument('--samples',type=int,default=118);p.add_argument('--render',action='store_true')
a=p.parse_args(sys.argv[sys.argv.index('--')+1:]);src=a.scene.resolve()
bpy.ops.wm.open_mainfile(filepath=str(src),load_ui=False,use_scripts=False)
sc=bpy.context.scene
out=a.out or src.parent;out.mkdir(exist_ok=True,parents=True)
parts=sorted((o for o in sc.objects if o.get('LightStage')),key=lambda x:x.name)
assert len(parts)==13 and sc.render.engine=='CYCLES'
packed=[im for im in bpy.data.images if im.packed_file]
ref=[o for o in sc.objects if o.name.startswith('原始模型')]
info=dict(blender=bpy.app.version_string,sha256=digest(src),file=src.name,parts=[],textures={},input_refs=len(ref),parameters=json.loads(sc['网页参数']))
if ref:
    assert len(ref)==1 and ref[0].hide_render and ref[0].hide_get()
    info['reference_faces']=len(ref[0].data.polygons)
    assert info['reference_faces']==sc['原始网格三角面']
    if (src.parent/'geometry.json').is_file():
        assert info['reference_faces']==json.loads((src.parent/'geometry.json').read_bytes())['faces']
trees={}
for ob in parts:
    m=bmesh.new();m.from_mesh(ob.data);m.transform(ob.matrix_world);m.normal_update();m.faces.ensure_lookup_table()
    edge=sum(not (x.is_contiguous and x.is_manifold) for x in m.edges)
    volume=m.calc_volume(signed=True)*1.e6
    tree=BVHTree.FromBMesh(m,epsilon=0.)
    trees[ob.name]=tree
    intersections=[]
    for i,j in tree.overlap(tree):
        if j>i and not set(m.faces[i].verts).intersection(m.faces[j].verts):
            intersections.append((i,j))
    info['parts'].append(dict(name=ob.name,vertices=len(m.verts),polygons=len(m.faces),open_or_flipped_edges=edge,
                          nonadjacent_intersections=len(intersections),volume_cm3=round(volume,5)))
    print('MESH',ob.name,edge,len(intersections),intersections[:3],round(volume,5),flush=True)
    assert not edge and volume>0.
    m.free()
# Mesh pairs are also checked before rendering. The top of the liquid can
# intersect the hollow straw by design. Report each overlap without silently
# treating an assembly of nested media as a certified mechanical CAD model.
info['pair_contacts']=[]
for i,name in enumerate(trees):
    for peer in list(trees)[i+1:]:
        n=len(trees[name].overlap(trees[peer]))
        if n:
            info['pair_contacts'].append([name,peer,n])
            print('CONTACT',name,peer,n)
assert len(packed)==3
for im in packed:
    name=im.name.split(' · ')[-1]+'.png'
    token=hashlib.sha256(im.packed_file.data).hexdigest()
    info['textures'][name]=dict(size=list(im.size),sha256=token)
    path=src.parent/'materials'/name
    if path.is_file():assert digest(path)==token
for k in [5,12]:assert parts[k].data.uv_layers.get('喷头纹理')
for k in ['LS_Ink','LS_Wet','LS_Mold']:assert parts[0].data.attributes.get(k)
info['wall_mm']=parts[0]['壁厚估计_mm']
assert abs(info['wall_mm']-info['parameters']['mm'])<.0001
info['cycles_engine']=sc.render.engine
(out/'ModelCheck.json').write_text(json.dumps(info,ensure_ascii=False,indent=2),'utf8')
if a.render:
    device=bpy.context.preferences.addons['cycles'].preferences
    try:
        device.compute_device_type='OPTIX';device.refresh_devices()
        for d in device.devices:d.use=d.type=='OPTIX'
        sc.cycles.device='GPU' if any(d.use for d in device.devices) else 'CPU'
    except Exception:sc.cycles.device='CPU'
    sc.render.resolution_x=round(.6816*a.height);sc.render.resolution_y=a.height
    sc.cycles.samples=a.samples;sc.cycles.adaptive_threshold=.012
    target=out/'CyclesCheck.png';sc.render.filepath=str(target)
    bpy.ops.render.render(write_still=True)
    info['preview']={'sha256':digest(target),'samples':a.samples,'height':a.height,'device':sc.cycles.device}
    (out/'ModelCheck.json').write_text(json.dumps(info,ensure_ascii=False,indent=2),'utf8')
print('CHECK COMPLETED',info['file'],info['input_refs'],len(parts),len(packed),flush=True)
