"""Blender 5.3. Build an editable photograph from a fixed schema, keeping the source scene unmodified.
Local blank Blender only. No code or path is read from a preset.
"""
from pathlib import Path
import sys,json,math,argparse,datetime
sys.dont_write_bytecode=True
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
from rig_values import BASE_CONFIG,read_preset,color,resolution,adjust_parts
from physical import *
def plain(name,color,roughness):
    m=bpy.data.materials.new(name);g=ng(m)
    n=shader(g,color,roughness);finish(g,n.outputs[0]);return m
def pattern(floor):
    m=bpy.data.materials.new('LS · 坐标格' if floor else 'LS · 透射条纹')
    g=ng(m)
    coord=node(g,'TexCoord',-2340,540,'世界中的面板')
    sep=node(g,'SeparateXYZ',-2130,540)
    put(g,sep.inputs[0],coord.outputs['Object'])
    def calc(op,a,b,xx,y):
        nd=node(g,'Math',xx,y);nd.operation=op
        put(g,nd.inputs[0],a)
        if b is not None:put(g,nd.inputs[1],b)
        return nd.outputs[0]
    def stripe(value,scale,offset,fraction,y):
        u=calc('MULTIPLY',value,scale,-1680,y)
        e=calc('ADD',u,offset,-1460,y)
        r=calc('FRACT',e,None,-1240,y)
        c=calc('SUBTRACT',r,.5,-1020,y)
        a=calc('ABSOLUTE',c,None,-800,y)
        return calc('LESS_THAN',a,fraction,-580,y)
    def tint(t,a,b,x,y):
        mix=node(g,'MixRGB',x,y)
        for i,v in enumerate([t,a,b]):put(g,mix.inputs[i],v)
        return mix.outputs[0]
    if floor:
        ax=stripe(sep.outputs[0],.5/S,.5,.011,550)
        ay=stripe(sep.outputs[1],.5/S,.5,.011,250)
        mark=calc('MAXIMUM',ax,ay,-365,530)
        col=tint(mark,(.72,.745,.742),(.173,.211,.237),-118,530)
    else:
        ang=calc('ARCTAN2',sep.outputs['X'],sep.outputs['Y'],-1910,510)
        ax=stripe(ang,30./math.pi,.37,.146,550)
        az=stripe(sep.outputs['Z'],1./(4.1*S),-5./4.1,.067,250)
        c=tint(ax,(.892,.905,.854),(.044,.063,.074),-350,510)
        col=tint(az,c,(.65,.26,.122),-120,510)
    out=shader(g,col,.55,x=130,y=535)
    finish(g,out.outputs[0],376,530)
    return m
def setting(sc,which):
    if which==0:return
    back=pattern(False) if which==2 else plain('LS · 浅灰背景',(.716,.742,.76),.72)
    floor=pattern(True) if which==2 else plain('LS · 浅灰桌面',(.675,.693,.712),.43)
    for ob in sc.objects:
        if ob.name.startswith('背景面'):ob.data.materials[0]=back
        elif ob.name.startswith(('暗部','墙边')):ob.hide_render=True;ob.hide_set(True)
        elif ob.name.startswith('桌面'):ob.data.materials[0]=floor
    # The test card needs back illumination in every direction.
    env=next(n for n in sc.world.node_tree.nodes if n.type=='BACKGROUND')
    env.inputs[1].default_value=.47
    li=next(c for c in bpy.data.collections if c.name.startswith('05'))
    for i in range(4):
        a=math.pi*.5*i
        area(li,'环境补光 %02d'%i,(sin(a)*18,cos(a)*18,6),(sin(a)*31,cos(a)*31,1.5),1.72,13,14,(.982,.99,1.))
def build(d,wh,samples):
    adjust_parts(C,d)
    C.update({'level':float(d['level']),'waterIor':float(d['ior']),'fluid':d['fluid'],'wall':float(d['mm'])/(1000.*S),
              'surface':float(d['rough']),'fog':d['haze']*.01,'density':d['density']*.01})
    sc=starter()
    if not d['ink']:PARTS[0].data.attributes['LS_Ink'].data.foreach_set('value',np.zeros(len(PARTS[0].data.polygons),np.float32))
    if not d['fluid']:
        PARTS[0].data.attributes['LS_Wet'].data.foreach_set('value',np.zeros(len(PARTS[0].data.polygons),np.float32))
        PARTS[1].hide_render=True;PARTS[1].hide_set(True)
    if not d['stem']:
        for ob in PARTS[2:4]:
            ob.hide_render=True;ob.hide_set(True)
    PARTS[0].data.update()
    materials()
    cam,key=setup(sc)
    setting(sc,d['room'])
    eye(cam,d['az'],d['elev'])
    cam.data.lens=49.*d['zoom']
    cam.data.shift_x=-d['x'];cam.data.shift_y=d['y']
    lamp_pos(key,d['key'])
    lamp_color=color(d['temp'])
    for ob in (key,*key.children):
        if ob.type=='LIGHT':
            ob.data.color=lamp_color
            ob.data.energy*=d['power']*.01
            ob.data.size*=d['size']*.01
            if ob==key:ob.data.size_y*=d['size']*.01
    sc.render.resolution_x,sc.render.resolution_y=wh
    sc.render.resolution_percentage=100
    sc.render.filepath='//LightStage_Render.png'
    sc.render.use_persistent_data=False
    sc.cycles.samples=samples;sc.cycles.preview_samples=28
    sc.cycles.adaptive_threshold=.009
    sc['网页参数']=json.dumps(d,ensure_ascii=False)
    sc['默认尺寸与介质']='高度、壁厚与折射率为近似值，未作实物计量。液位为内腔高度比例。'
    sc['操作']='F12 出图。主光和附属灯一起移动。使用网页重新导出参数可以改变液位并重建湿壁区域。'
    bpy.context.view_layer.update();camera_view(key)
    return sc
def reference(sc):
    # Retain this job's actual Hunyuan output as an optional comparison in Blender.
    g=np.load(D.parent/'geometry.npz',allow_pickle=False)
    raw=np.float64(g['v']);faces=np.int32(g['f'])
    mid=(raw.max(0)+raw.min(0))*.5
    q=(raw-mid)*10./np.ptp(raw[:,1])
    xyz=np.stack([q[:,0],-q[:,2],q[:,1]-Z0],1)*S
    mes=bpy.data.meshes.new('混元 · 原始网格参考')
    mes.from_pydata(xyz.tolist(),[],faces.tolist());mes.update()
    obj=bpy.data.objects.new('原始模型 · 参考用',mes)
    group=coll('08 · 混元原始网格（默认隐藏）')
    group.objects.link(obj);obj.hide_render=True;obj.hide_set(True)
    obj['说明']='网络初模仅作整体缩放和轴转换。光学分件根据轮廓与模板另外拟合。'
    sc['网格来源']='Hunyuan3D-2mv / '+(D.parent.name)
    sc['原始网格三角面']=len(faces)
def main():
    p=argparse.ArgumentParser()
    p.add_argument('--preset',type=Path)
    p.add_argument('--asset-folder',type=Path)
    p.add_argument('--height',type=int,default=1520)
    p.add_argument('--samples',type=int,default=256)
    p.add_argument('--dest',type=Path)
    p.add_argument('--only-model',action='store_true')
    a=p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    schema='LightStage.SprayInferred/1' if AUTO else 'LightStage.Spray190/1'
    cfg={**BASE_CONFIG,'ior':C['waterIor'],'level':C['level'],'fluid':C.get('fluid',True),'stem':C.get('stemVisible',True)}
    d,ds=read_preset(a.preset,schema) if a.preset else (cfg,[1080,1584])
    wh=resolution(ds,min(3072,max(256,a.height)))
    if not a.dest:
        a.dest=(D.parent if AUTO else ROOT.parent)/'renders'/datetime.datetime.now().strftime('Studio_%Y%m%d_%H%M%S_%f')
    folder=a.dest.resolve()
    folder.mkdir(parents=True,exist_ok=True)
    scene_file='LightStage_Auto.blend' if AUTO else 'LightStage_Optics.blend'
    if any((folder/k).exists() for k in [scene_file,'LightStage_Render.png','LightStage-rig.json']):
        raise FileExistsError('This destination already has a scene. Use a new output directory.')
    sc=build(d,wh,min(4096,max(1,a.samples)))
    if AUTO:reference(sc)
    packed=[im for im in bpy.data.images if im.name.startswith(('实拍印刷','泵头测色'))]
    assert len(packed)==3 and all(im.packed_file is not None for im in packed)
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/scene_file),compress=True)
    meta={'format':schema,'parameters':d,'canvas':ds}
    (folder/'LightStage-rig.json').write_text(json.dumps(meta,indent=2),'utf8')
    if not a.only_model:
        sc.render.filepath=str(folder/'LightStage_Render.png')
        bpy.ops.render.render(write_still=True)
    print('RESULT',json.dumps({**report(),'resolution':wh,'packed':len(packed),'device':sc.cycles.device}),str(folder),flush=True)
if __name__=='__main__':main()
