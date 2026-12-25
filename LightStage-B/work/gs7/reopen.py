"""Inspect a portable .blend without rebuilding it, then render changed light and view controls."""
from pathlib import Path
import math,sys,hashlib,json
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from physical import *
from rig_values import read_preset
out=Path(__file__).resolve().parents[2]/'outputs'/'GS7'
val=out/'validation'
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
    bpy.ops.wm.open_mainfile(filepath=str(out/'LightStage_Optics.blend'),load_ui=False,use_scripts=False)
    sc=bpy.context.scene
    B=sorted((o for o in sc.objects if o.get('LightStage')),key=lambda x:x.name)
    assert len(B)==13 and sc.render.engine=='CYCLES'
    info={'blender':bpy.app.version_string,'type':sc.render.engine,'source':'LightStage_Optics.blend','hash':sha((out/'LightStage_Optics.blend').read_bytes()),'parts':[],'packed':{},'shots':{}}
    for part in B:
        bm=bmesh.new();bm.from_mesh(part.data);bm.normal_update()
        defects=sum(not (e.is_manifold and e.is_contiguous) for e in bm.edges)
        vol=bm.calc_volume(signed=True)
        record=dict(name=part.name,vertices=len(bm.verts),faces=len(bm.faces),boundary_or_flipped=defects,volume_cm3=vol*1.e6)
        info['parts'].append(record)
        bm.free()
        print('CHECK',record)
        assert defects==0 and vol>0
    for name in ('front','back','pump'):
        tex=bpy.data.images.get(('泵头测色 · ' if name=='pump' else '实拍印刷 · ')+name)
        assert tex and tex.packed_file and tex.size[0]>0
        token=sha(tex.packed_file.data)
        assert token==sha((out/'Cycles'/'studio'/(name+'.png')).read_bytes())
        info['packed'][name]=dict(size=list(tex.size),sha256=token)
    assert len(B[0].data.uv_layers)==2
    for ix in [5,12]:assert B[ix].data.uv_layers.get('喷头纹理') is not None
    for index,attr in ((0,'LS_Ink'),(0,'LS_Wet'),(1,'LS_Meniscus')):
        values=[a.value for a in B[index].data.attributes[attr].data]
        assert min(values)==0 and max(values)==1
    info['height_mm']=(max(v.co.z for v in B[-1].data.vertices)-min(v.co.z for v in B[0].data.vertices))*1.e3
    info['wall_mm']=B[0]['壁厚估计_mm']
    info['liquid_level_mm']=B[1]['液面估计_mm']
    cam=sc.camera;light=bpy.data.objects.get('01 主光 · 可以移动')
    assert light and len(light.children)==1
    info['lamp_count']=len([ob for ob in sc.objects if ob.type=='LIGHT'])
    info['samples']=sc.cycles.samples
    info['res']=[sc.render.resolution_x,sc.render.resolution_y]
    p=bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type='OPTIX';p.refresh_devices()
        for dev in p.devices:dev.use=dev.type=='OPTIX'
        sc.cycles.device='GPU' if any(dev.type=='OPTIX' for dev in p.devices) else 'CPU'
    except Exception:sc.cycles.device='CPU'
    info['device']=sc.cycles.device
    sc.render.use_persistent_data=True
    # Small QA images. The full-size frame and the saved file use 256 samples.
    sc.render.resolution_x=728;sc.render.resolution_y=1068;sc.cycles.samples=98
    info['proof_samples']=sc.cycles.samples;info['proof_res']=[728,1068]
    for name,preset in [('LightLeft','01_Window'),('LightRight','02_Right'),('Side','03_Side'),('Back','04_Back'),('Nozzle','08_Macro')]:
        d,_=read_preset(out/'presets'/(preset+'.json'))
        if name!='LightLeft':
            eye(cam,d['az'],d['elev']);lamp_pos(light,d['key'])
            cam.data.lens=49.*d['zoom'];cam.data.shift_x=-d['x'];cam.data.shift_y=d['y']
        bpy.context.view_layer.update()
        pos=light.matrix_world.translation
        az=math.degrees(math.atan2(pos[0],-pos[1]))
        assert abs(az-d['key'])<.0002
        aux=light.children[0].matrix_world.translation
        auxaz=math.degrees(math.atan2(aux[0],-aux[1]))
        assert abs(auxaz-d['key'])<.0002,(az,auxaz)
        cp=cam.matrix_world.translation
        assert abs(math.degrees(math.atan2(cp[0],-cp[1]))-((d['az']+180)%360-180))<.001
        path=val/(name+'.png')
        sc.render.filepath=str(path)
        bpy.ops.render.render(write_still=True)
        proof=dict(main_xyz=list(pos),aux_xyz=list(aux),camera=list(cp),az=d['az'],key=d['key'],sha256=sha(path.read_bytes()))
        info['shots'][name]=proof
        (val/'cycles.json').write_text(json.dumps(info,indent=2,ensure_ascii=False),'utf-8')
    print('VERIFIED',info['res'],info['samples'],len(info['parts']),len(info['shots']),info['packed'])
if __name__=='__main__':main()
