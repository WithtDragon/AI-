"""Editable optical scene. Run only in a new factory-startup headless Blender process."""
from pathlib import Path
import sys,math,os,json,argparse
sys.path.insert(0,str(Path(__file__).resolve().parent))
from form import *
from mathutils import Vector
UVIM={}
FILM=C.get('resin',0)>=3
# Restraint for neutral, non-cyan materials: calibration belongs only to the measured hue range.
def weight():
    color=C.get('capColor',[.18,.58,.65]);body=C.get('bodyColor',[.41,.89,1.])
    return float(np.clip(min((min(color[1:])-color[0])/.34,(min(body[1:])-body[0])/.40),0.,1.)) if FILM else 0.
AQUA=weight()
def calibrated(a,b):
    return tuple(float(q) for q in np.array(a)*(1.-AQUA)+np.array(b)*AQUA)
def ng(mat):
    if not mat.node_tree:mat.use_nodes=True
    mat.node_tree.nodes.clear()
    return mat.node_tree
def node(g,kind,x,y,title=''):
    n=g.nodes.new('ShaderNode'+kind)
    n.location=(x,y);n.width=190
    if title:n.label=title
    return n
def put(g,s,v):
    if isinstance(v,bpy.types.NodeSocket):g.links.new(v,s)
    elif isinstance(v,tuple) and len(v)==3:s.default_value=(*v,1.)
    else:s.default_value=v
def shader(g,color,r,ior=1.46,trans=.0,x=0,y=0,title='',coat=0.,coatr=.1):
    n=node(g,'BsdfPrincipled',x,y,title)
    for name,v in [('Base Color',color),('Roughness',r),('IOR',ior),('Transmission Weight',trans),('Coat Weight',coat),('Coat Roughness',coatr)]:
        put(g,n.inputs[name],v)
    return n
def dielectric(g,color,r,ior,x=0,y=0,title=''):
    n=node(g,'BsdfGlass',x,y,title)
    for name,v in [('Color',color),('Roughness',r),('IOR',ior)]:put(g,n.inputs[name],v)
    return n.outputs[0]
def empty(g,x,y):return node(g,'BsdfTransparent',x,y,'透明介质边界').outputs[0]
def blend(g,a,b,fac,x,y,title=''):
    n=node(g,'MixShader',x,y,title)
    for k,v in enumerate([fac,a,b]):put(g,n.inputs[k],v)
    return n.outputs[0]
def scal(g,v,lo,hi,x,y,title):
    n=node(g,'MapRange',x,y,title);put(g,n.inputs['Value'],v)
    n.inputs['From Min'].default_value=.20;n.inputs['From Max'].default_value=.80
    n.inputs['To Min'].default_value=lo;n.inputs['To Max'].default_value=hi
    return n.outputs[0]
def rough(g,r,variation,x=-840,y=-410):
    uv=node(g,'TexCoord',x,y,'表面坐标')
    noise=node(g,'TexNoise',x+236,y,'细微光泽变化')
    put(g,noise.inputs['Vector'],uv.outputs['Object'])
    noise.inputs['Scale'].default_value=1330.
    noise.inputs['Detail'].default_value=3.1
    return scal(g,noise.outputs['Fac'],max(.011,r-variation),r+variation,x+473,y,'粗糙度')
def finish(g,s,x=550,y=0,volume=None):
    n=node(g,'OutputMaterial',x,y);put(g,n.inputs['Surface'],s)
    if volume:put(g,n.inputs['Volume'],volume)
def absorption(g,color,d,x,y):
    n=node(g,'VolumeAbsorption',x,y,'体吸收 · 厚处颜色更浓')
    put(g,n.inputs['Color'],color);n.inputs['Density'].default_value=d
    return n.outputs[0]
def coefficient_volume(g,key,default,x,y):
    coeff=np.float64(C.get(key,default))/S
    if key=='wallAttenuation':
        coeff*=C.get('density',1.)*np.asarray(calibrated((1.,1.,1.),(.984,.832,1.509)))
    else:coeff*=np.asarray(calibrated((1.,1.,1.),(1.225,1.267,1.234)))
    density=float(max(coeff)*1.038)
    absorb=absorption(g,tuple(float(u) for u in np.clip(1.-coeff/density,0.,1.)),density,x,y)
    return absorb
def pump_uv(g,base,weight):
    u=node(g,'UVMap',-1110,545,'泵头 · 实物纹理');u.uv_map='喷头纹理'
    tx=node(g,'TexImage',-869,550,'纹理测色 · 部分保留实拍信息')
    tx.image=UVIM['pump'];tx.extension='EXTEND';tx.interpolation='Cubic'
    put(g,tx.inputs['Vector'],u.outputs['UV'])
    mix=node(g,'MixRGB',-455,409,'实物颜色与塑料底色')
    put(g,mix.inputs[0],weight);put(g,mix.inputs[1],base);put(g,mix.inputs[2],tx.outputs['Color'])
    return mix.outputs[0]
def pigment(g,diel,printmask):
    branch=diel
    for i,(fname,uid) in enumerate([('front','正面印刷'),('back','背面印刷')]):
        tex=UVIM[fname]
        y=790-i*1280
        uv=node(g,'UVMap',-1110,y,uid);uv.uv_map=uid
        t=node(g,'TexImage',-870,y,uid+' · 实拍分离')
        t.image=tex;t.extension='CLIP';t.interpolation='Cubic'
        put(g,t.inputs['Vector'],uv.outputs['UV'])
        ink=node(g,'MixRGB',-614,y,'油墨中性校准')
        ink.blend_type='MULTIPLY'
        put(g,ink.inputs[0],1.);put(g,ink.inputs[1],t.outputs['Color'])
        put(g,ink.inputs[2],(calibrated((.397,.564,.608),(.088,.895,1.31)) if FILM else (.362,.538,.597)) if not i else ((.412,.750,.859) if FILM else (.631,.828,.897)))
        if i==0 and AQUA>.01:
            # Distinguish dyed ink and neutral white. The diffuse response of
            # saturated ink is darker than the paper-white text in this setup.
            hsv=node(g,'SeparateColor',-1160,y-241,'实拍饱和度')
            hsv.mode='HSV'
            put(g,hsv.inputs[0],t.outputs['Color'])
            dr=scal(g,hsv.outputs[1],0.,AQUA,-899,y-327,'彩墨范围')
            dr.node.inputs['From Min'].default_value=.384
            dr.node.inputs['From Max'].default_value=.774
            ne=node(g,'MixRGB',-638,y-252,'彩墨反射率')
            ne.blend_type='MULTIPLY'
            put(g,ne.inputs[0],dr);put(g,ne.inputs[1],ink.outputs[0])
            put(g,ne.inputs[2],(.89,.606,.53));ink=ne
        s=node(g,'BsdfDiffuse',-353,y,uid+' · 柔光油墨')
        put(g,s.inputs['Color'],ink.outputs[0]);put(g,s.inputs['Roughness'],.352)
        trans=node(g,'BsdfTranslucent',-305,y-818,'薄层漫透射')
        put(g,trans.inputs['Color'],ink.outputs[0])
        rev=node(g,'NewGeometry',-870,y-770,'油墨背面')
        strength=scal(g,rev.outputs['Backfacing'], (.094 if FILM and i else .065),(.89 if FILM and i else .45),-579,y-785,'半透印刷层')
        ink_out=blend(g,s.outputs[0],trans.outputs[0],strength,-51,y-378,uid+' · 正反不同透射')
        mask=node(g,'Math',-85,y+110,'外壁油墨覆盖度');mask.operation='MULTIPLY'
        put(g,mask.inputs[0],t.outputs['Alpha']);put(g,mask.inputs[1],printmask)
        branch=blend(g,branch,ink_out,mask.outputs[0],177+i*245,480-i*400,uid)
    return branch
def materials():
    for fname in ('front','back','pump'):
        t=bpy.data.images.load(str(D/(fname+'.png')),check_existing=True)
        t.name=('泵头测色 · ' if fname=='pump' else '实拍印刷 · ')+fname;t.alpha_mode='STRAIGHT';t.colorspace_settings.name='sRGB';t.pack()
        t.filepath='//textures/'+fname+'.png'
        UVIM[fname]=t
    for key,m in MATERIALS.items():
        g=ng(m);m.diffuse_color=(.065,.50,.60,1.)
        if key.startswith('瓶壁'):
            def feature(tag,x,y):
                obj=node(g,'Attribute',x,y,tag);obj.attribute_name=tag
                return obj.outputs['Fac']
            wet=feature('LS_Wet',-1134,90)
            printmask=feature('LS_Ink',-1235,1247)
            r0=C.get('surface',.112)
            r=rough(g,r0,min(.035,r0*.32),-1410,-1470)
            ior=scal(g,wet,C['glassIor'],C['glassIor']/C['waterIor'],-767,90,'内外相对折射率')
            if AQUA>.01:
                surf_r=node(g,'Math',-871,-1657,'浸润内表面 · 有效粗糙度')
                surf_r.operation='MULTIPLY';put(g,surf_r.inputs[0],r)
                put(g,surf_r.inputs[1],scal(g,wet,1.-.12*AQUA,1.-.51*AQUA,-1145,-1793,'湿壁内面'))
                r=surf_r.outputs[0]
            surf=dielectric(g,(.989,.999,1.),r,ior,-214,32,'吹塑瓶壁')
            bump=node(g,'Bump',-674,-189,'吹塑橘皮 · 微米起伏估计')
            noise=node(g,'TexNoise',-951,-196,'成型细纹')
            uv=node(g,'TexCoord',-1194,-186,'瓶身空间')
            put(g,noise.inputs['Vector'],uv.outputs['Object'])
            put(g,noise.inputs['Scale'],805.);put(g,noise.inputs['Detail'],2.44)
            put(g,bump.inputs['Height'],noise.outputs['Fac'])
            put(g,bump.inputs['Strength'],min(.87,(.55 if FILM else .42)*(r0/.112)**.66));put(g,bump.inputs['Distance'],.000029)
            put(g,surf.node.inputs['Normal'],bump.outputs['Normal'])
            face=feature('LS_Mold',-1154,-1272)
            scat=scal(g,face,((.030-.013*AQUA) if FILM else .023)*(r0/.112)**.68,((.116-.026*AQUA) if FILM else .148)*(r0/.112)**.43,-849,-972,'微雾层 · 近似散射')
            diffuse=node(g,'BsdfDiffuse',-557,-794,'吹塑纹理')
            col=C.get('bodyColor',[.365,.916,1.])
            cloud=tuple(float(u*u*.62) for u in col)
            put(g,diffuse.inputs['Color'],calibrated(cloud,(.057,.318,.515)))
            put(g,diffuse.inputs['Roughness'],.438)
            put(g,diffuse.inputs['Normal'],bump.outputs['Normal'])
            shell=blend(g,surf,diffuse.outputs[0],scat,-8,-93,'微雾塑料表层')
            if AQUA>.01:
                haze=node(g,'BsdfTranslucent',-429,-1291,'浸液面少量漫透光 · 估计')
                put(g,haze.inputs[0],(.799,.934,.941))
                haze_ratio=scal(g,wet,.0, .074*AQUA,-704,-1357,'浸液权重')
                shell=blend(g,shell,haze.outputs[0],haze_ratio,-18,-506,'浸液界面近似')
            out=pigment(g,shell,printmask)
            vol=coefficient_volume(g,'wallAttenuation',[9.65,1.36,.574],518,-370)
            finish(g,out,885,206,vol)
        elif key.startswith('液'):
            tag=node(g,'Attribute',-368,-18,'液面范围');tag.attribute_name='LS_Meniscus'
            surf=blend(g,empty(g,-361,380),dielectric(g,(.995,.999,1.),.023,C['waterIor'],-345,-333,'液面 · 空气'),tag.outputs['Fac'],7,173,'弯月面')
            vol=coefficient_volume(g,'liquidAttenuation',[.505,.073,.014],0,-250)
            finish(g,surf,394,100,vol)
        elif key.startswith('吸管'):
            wet='浸入' in key and C.get('fluid',True)
            m.diffuse_color=(.70,.85,.87,1.)
            n=shader(g,(.44,.75,.75) if wet else (.55,.79,.80),rough(g,.22,.034),1.445/C["waterIor"] if wet else 1.39,(.78 if FILM else .81) if wet else (.46 if FILM else .56),0,10,'微透软管')
            branch=blend(g,n.outputs[0],empty(g,5,-910),(.28 if FILM else .47) if wet else (.12 if FILM else .29),320,0)
            finish(g,branch,625,0)
        elif key in ('外罩 · 透明蓝','泵 · 齿纹蓝','泵 · 透明蓝'):
            cap=key.startswith('外');knurl='齿纹' in key
            tint=(.12,.856,.865) if cap else ((.028,.776,.808) if knurl else (.110,.824,.864))
            if 'capColor' in C:
                rgb=np.float64(C['capColor']);hue=rgb/max(rgb)
                if FILM:
                    hue=np.where(hue>.62,hue**(.49+.13*AQUA),hue**(1.26+.33*AQUA))
                tint=tuple(float(u) for u in np.minimum(1.,np.power(hue,1.82)*.93+.016))
                m.diffuse_color=(*tint,1.)
            else:hue=np.float64([.31,.898,1.])
            albedo=pump_uv(g,tint,.42 if cap else .36) if cap or knurl else tint
            fog=C.get('fog',.42)
            gloss=(.073+.266*fog) if cap else (.055+.12*fog if knurl else .121)
            if FILM:
                # A clear shell, not a painted metal layer. Light should reach
                # the internal pump and pick up pigment with distance in resin.
                gloss=(.073+.167*fog) if cap else (.044+.126*fog if knurl else .117)
                veil=node(g,'MixRGB',-218,566,'透明基体与色母')
                put(g,veil.inputs[0],(.185+.104*fog) if cap else (.666 if knurl else .53))
                put(g,veil.inputs[1],(calibrated((.922,.991,1.),(.017,.845,1.)) if knurl else calibrated((.922,.991,1.),(.262,.963,1.))))
                put(g,veil.inputs[2],albedo)
                if cap and AQUA>.01:
                    # The stepped skirt is optically thicker than the hood.
                    capuv=node(g,'UVMap',-1120,1020,'罩壳轴向坐标');capuv.uv_map='喷头纹理'
                    split=node(g,'SeparateXYZ',-880,1043,'裙边位置')
                    put(g,split.inputs[0],capuv.outputs[0])
                    foot=scal(g,split.outputs['Y'],AQUA,0.,-635,1045,'下缘色深')
                    foot.node.inputs['From Min'].default_value=.585;foot.node.inputs['From Max'].default_value=.628
                    lip=node(g,'MixRGB',-227,937,'加厚止口')
                    lip.blend_type='MULTIPLY'
                    put(g,lip.inputs[0],foot);put(g,lip.inputs[1],veil.outputs[0])
                    put(g,lip.inputs[2],(.748,.79,.793));veil=lip
                tr=(.997-.048*fog) if cap else (.914-.116*fog if knurl else .896)
                node0=shader(g,veil.outputs[0],rough(g,gloss,.040),1.493,tr,0,0,'半透注塑聚合物')
                b=node(g,'Bump',-305,-682,'细小成型起伏')
                no=node(g,'TexNoise',-600,-874,'模具纹')
                tex=node(g,'TexCoord',-861,-879,'模具空间')
                put(g,no.inputs['Vector'],tex.outputs['Object'])
                put(g,no.inputs['Scale'],1020.);put(g,no.inputs['Detail'],2.8)
                put(g,b.inputs['Height'],no.outputs['Fac'])
                put(g,b.inputs['Strength'],.28+.33*fog);put(g,b.inputs['Distance'],.000018)
                put(g,node0.inputs['Normal'],b.outputs['Normal'])
            else:
                node0=shader(g,albedo,rough(g,gloss,.052),1.493,.988-.216*fog if cap else (.96-.20*fog if knurl else .847),0,0,'有色注塑件',.041,.137)
            trans=node(g,'BsdfTranslucent',75,-766,'注塑件漫透光')
            put(g,trans.inputs['Color'],albedo)
            mix=blend(g,node0.outputs[0],trans.outputs[0],(.024+.118*fog if cap else .012+.132*fog) if FILM else (.004+.148*fog if cap else (.004+.107*fog if knurl else .076)),322,65,'轻雾散射近似')
            vol=absorption(g,tuple(float(u) for u in np.maximum(.0,1.-np.maximum(.043,1.-hue)*((1.399 if not FILM else 1.64)))),(738. if cap else 226.) if FILM else (353. if cap else 145.),331,-376)
            finish(g,mix,628,0,vol)
        else:
            if key=='泵 · 芯座':base=(.011,.662,.689);tr=.36
            elif key=='泵 · 乳白芯':base=(.49,.78,.798);tr=.60
            else:base=(.007,.19,.20);tr=.04
            if 'capColor' in C and key!='泵 · 乳白芯':
                mid=np.float64(C['capColor']);mid/=max(mid)
                if FILM:mid=np.where(mid>.60,mid**.32,mid**1.18)
                base=tuple(float(u) for u in mid**(1.38 if FILM else 2.)*(.19 if key=='喷孔' else (.948 if FILM else .62)))
            n=shader(g,base,rough(g,.25,.03),1.43,tr,0,0,'内芯',.11,.113)
            finish(g,n.outputs[0],370,0)
def boardmaterial(wood=True):
    m=bpy.data.materials.new('LS · 浅木桌面' if wood else 'LS · 暖灰墙面')
    g=ng(m)
    uv=node(g,'TexCoord',-1100,210,'空间坐标')
    map0=node(g,'Mapping',-865,210,'木纤维' if wood else '细石纹')
    put(g,map0.inputs['Vector'],uv.outputs['Object'])
    map0.inputs['Scale'].default_value=(1.94,5.7,4) if wood else (1.,1.,1.)
    nois=node(g,'TexNoise',-592,172,'自然变化')
    put(g,nois.inputs['Vector'],map0.outputs[0])
    for k,v in [('Scale',38. if wood else 7.),('Roughness',.58),('Detail',4.8),('Distortion',.18)]:nois.inputs[k].default_value=v
    ramp=node(g,'ValToRGB',-336,260,'桌面明度')
    put(g,ramp.inputs[0],nois.outputs['Fac'])
    a,b=ramp.color_ramp.elements
    a.position=.21;b.position=.81
    a.color=(.120,.072,.035,1) if wood else (.212,.225,.226,1)
    b.color=(.332,.224,.118,1) if wood else (.317,.329,.320,1)
    r=scal(g,nois.outputs['Fac'],(.261 if FILM else .308),(.389 if FILM else .456),-225,-3,'亚光')
    n=shader(g,ramp.outputs[0],r,1.47,0.,80,255,'涂层',.086 if wood else .0,.328)
    finish(g,n.outputs[0],440,240)
    return m
def board(name,col,verts,mat):
    m=bpy.data.meshes.new(name)
    m.from_pydata([meter(v) for v in verts],[],[(0,1,2,3)]);m.update()
    o=bpy.data.objects.new(name,m);col.objects.link(o);o.data.materials.append(mat);return o
def point(o,v):
    o.rotation_euler=(Vector(meter(v))-o.location).to_track_quat('-Z','Y').to_euler()
def camera(sc,col):
    cam=bpy.data.cameras.new('LS · 物品摄影 50mm');o=bpy.data.objects.new('相机 · 正面',cam);col.objects.link(o)
    cam.lens=49.;cam.sensor_fit='VERTICAL';cam.sensor_height=36.;cam.clip_start=.002;cam.clip_end=10.
    cam.dof.use_dof=True;cam.dof.aperture_fstop=9.7;cam.dof.aperture_blades=9
    sc.camera=o;return o
def eye(o,az,elev):
    a,b=map(math.radians,[az,elev]);dist=16.65
    o.location=meter((sin(a)*cos(b)*dist,-cos(a)*cos(b)*dist,sin(b)*dist))
    point(o,(0.,0.,.29));o.data.dof.focus_distance=S*(dist-.74)
def area(col,name,loc,look,power,size,side,color):
    d=bpy.data.lights.new(name,'AREA')
    o=bpy.data.objects.new(name,d);col.objects.link(o)
    o.location=meter(loc);point(o,look)
    d.energy=power;d.color=color;d.shape='RECTANGLE';d.size=size*S;d.size_y=side*S
    if hasattr(d,'cycles') and hasattr(d.cycles,'is_caustics_light'):d.cycles.is_caustics_light=True
    return o
def lamp_pos(o,az):
    a=math.radians(az);o.location=meter((sin(a)*13.7,-cos(a)*13.7,8.2));point(o,(0,0,-.75))
def setup(sc,checks=False):
    lights=coll('05 · 摄影灯光');stage=coll('06 · 实景桌面');views=coll('07 · 相机')
    desk=board('桌面 · 白橡木',stage,[(-12.4,-12.8,-5),(12.4,-12.8,-5),(12.4,11.7,-5),(-12.4,11.7,-5)],boardmaterial())
    room=coll('06b · 环形背景')
    wall=boardmaterial(False)
    dark=bpy.data.materials.new('LS · 深色墙板')
    g=ng(dark);n=shader(g,(.029,.042,.055),.69);finish(g,n.outputs[0])
    frame=bpy.data.materials.new('LS · 背景木饰面')
    g=ng(frame);n=shader(g,(.142,.101,.075),.56);finish(g,n.outputs[0])
    # Set and board edges are all outside the camera orbit.
    for i in range(12):
        t=i*pi/6
        a0=Vector((sin(t),cos(t),0));b0=Vector((cos(t),-sin(t),0))
        def pane(name,left,right,dist,mt):
            p=a0*dist+b0*left;q=a0*dist+b0*right
            return board(name,room,[(p.x,p.y,-37),(q.x,q.y,-37),(q.x,q.y,50),(p.x,p.y,50)],mt)
        span=math.tan(pi/12)*31.
        pane('背景面 %02d'%(i+1),-span-.04,span+.04,31.,dark if i%3==0 else wall)
        if i%3==1:pane('墙边 %02d'%i,-span,-span+1.75,30.7,frame)
        if i%3==2:pane('墙边 %02d'%i,span-2.2,span,30.7,frame)
        if i%3==0:pane('暗部 %02d'%i,-span+.62,-span+1.,30.65,frame)
    key=area(lights,'01 主光 · 可以移动',(0,-12,7),(0,0,0),3.87,2.31,5.21,(1.,.952,.88))
    lamp_pos(key,-36.)
    # A narrow matching strip shares the physical stand with the key.
    # Tracking local coordinates via parenting keeps both emitters together.
    a=math.radians(-36.)
    strip=area(lights,'01b 主灯附属柔光条',(5.65*sin(a),-5.65*cos(a),.08),(0,0,-.75), .059,.43,9.13,(.680,.954,1.))
    bpy.context.view_layer.update()
    transform=strip.matrix_world.copy()
    strip.parent=key
    strip.matrix_world=transform
    bpy.context.view_layer.update()
    area(lights,'02 逆光 · 细长柔光箱',(7.8,5.4,2.35),(0.,0.,-.35),(.027 if FILM else .115),1.99,12.,(.753,.917,1.))
    area(lights,'03 透射光',(-6.,7.5,4.8),(0,0,-2.36),(.069 if FILM else .33),5.5,7.5,(.901,.976,1.))
    area(lights,'04 墙面反射',(5.6,14,6),(-3.,25,1.),.87,5.,12.,(.95,.967,1.))
    area(lights,'05 细条高光',(-3.65,-10.4,2.25),(0,0,0),.009,1.05,8.9,(.79,.94,1.))
    low=area(lights,'06 低位透射条',(1.54,2.68,-4.22),(0.,0.,-4.62),(.016 if FILM else .0085),1.50,.816,(.691,1.,.541))
    low.data.spread=math.radians(62.)
    if FILM:
        hood=area(lights,'08 高位透光板',(5.33,2.04,5.3),(.0,.0,4.12),.063,2.25,2.56,(.41,.946,1.))
        hood.data.spread=math.radians(40.)
        label=area(lights,'09 背标柔光',(-7.08,5.61,.22),(.0,.0,-1.06),.207,6.42,6.98,(.949,1.,.889))
        label.data.spread=math.radians(58.)
        # A real off-axis fill aimed at the thick foot. It is fixed in world
        # space and never follows the camera or the product's relative angle.
        if AQUA>.01:
            edge=area(lights,'10 瓶底侧面反光板',(3.115,-2.347,-4.13),(.26,.0,-4.68),.0101*AQUA,.745,.576,(.025,1.,.571))
            edge.data.spread=math.radians(32.)
    area(lights,'07 顶部反射板',(-1.67,1.45,7.56),(0.,0.,.7),.129,3.41,2.19,(.74,.93,1.))
    w=bpy.data.worlds.new('LS · 中性环境')
    if not w.node_tree:w.use_nodes=True
    sc.world=w
    bg=next((n for n in w.node_tree.nodes if n.type=='BACKGROUND'),None)
    if bg is not None:
        bg.inputs[0].default_value=(.514,.686,.866,1);bg.inputs[1].default_value=.39
    sc.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type='OPTIX';p.refresh_devices()
        for d in p.devices:d.use=d.type=='OPTIX'
        sc.cycles.device='GPU' if any(d.type=='OPTIX' for d in p.devices) else 'CPU'
    except Exception:sc.cycles.device='CPU'
    print('device',sc.cycles.device)
    attrs=dict(max_bounces=24,transmission_bounces=21,glossy_bounces=8,diffuse_bounces=4,transparent_max_bounces=28,
        caustics_reflective=True,caustics_refractive=True,use_denoising=True,sample_clamp_indirect=9.,blur_glossy=.22,use_adaptive_sampling=True,adaptive_threshold=.017)
    for k,v in attrs.items():
        if hasattr(sc.cycles,k):setattr(sc.cycles,k,v)
    for o in PARTS:
        if hasattr(o.cycles,'is_caustics_caster') and o in PARTS[:2]:o.cycles.is_caustics_caster=True
    if hasattr(desk.cycles,'is_caustics_receiver'):desk.cycles.is_caustics_receiver=True
    sc.view_settings.view_transform='AgX'
    try:sc.view_settings.look='AgX - Medium High Contrast'
    except:pass
    sc.view_settings.exposure=-.14
    sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGB';sc.render.resolution_percentage=100
    cam=camera(sc,views);eye(cam,6.5,12.);bpy.context.view_layer.update()
    return cam,key
def material_check():
    folder=Path.home()/'.codex/skills/scenario-blender-texturing-shading/scripts'
    if not folder.exists():return {}
    sys.path.insert(0,str(folder));import bx_materials as mt
    reports={k:mt.audit_material(m,next(o for o in PARTS if m.name in o.data.materials)) for k,m in MATERIALS.items()}
    (D/'material-audit.json').write_text(json.dumps(reports,indent=2,ensure_ascii=False,default=str),'utf8')
    return reports
def render(sc,cam,light,tag,az,el,light_angle,h,samples):
    sc.render.resolution_x=round(h*.6816);sc.render.resolution_y=h;sc.cycles.samples=samples
    sc.cycles.preview_samples=min(32,samples)
    eye(cam,az,el);lamp_pos(light,light_angle)
    bpy.context.view_layer.update()
    sc.render.filepath=str(D/(tag+'.png'))
    bpy.ops.render.render(write_still=True)
def camera_view(key):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=key;key.select_set(True)
    for screen in bpy.data.screens:
        for area0 in screen.areas:
            if area0.type=='VIEW_3D':
                space=area0.spaces.active
                space.overlay.show_overlays=False
                space.region_3d.view_perspective='CAMERA'
                space.region_3d.view_rotation=bpy.context.scene.camera.rotation_euler.to_quaternion()
                space.region_3d.view_location=Vector(meter((0,0,0)))
                space.region_3d.view_distance=S*17.
                space.clip_start=.001
                space.region_3d.view_camera_zoom=8.
                space.shading.color_type='MATERIAL';space.shading.light='STUDIO'
    bpy.context.preferences.filepaths.save_version=0
def main():
    pa=argparse.ArgumentParser()
    pa.add_argument('--samples',type=int,default=24)
    pa.add_argument('--height',type=int,default=860)
    pa.add_argument('--views',default='4,-41,13.5,baseline')
    pa.add_argument('--save',default='physical')
    pa.add_argument('--audit',action='store_true')
    a=pa.parse_args(sys.argv[sys.argv.index('--')+1:])
    sc=starter();materials()
    cam,key=setup(sc)
    if os.getenv('LIGHTSTAGE_CPU')=='1':
        sc.cycles.device='CPU';sc.render.threads_mode='FIXED';sc.render.threads=3
    if a.audit:material_check()
    sc.render.resolution_x=1080;sc.render.resolution_y=1584;sc.cycles.samples=384;sc.cycles.preview_samples=32
    sc.render.filepath='//LightStage_Render.png'
    sc.render.use_persistent_data=True
    camera_view(key)
    bpy.ops.wm.save_as_mainfile(filepath=str(D/(a.save+'.blend')),compress=True)
    for row in a.views.split('/'):
        if row=='none':continue
        aa,la,ee,tag=row.split(',')
        render(sc,cam,key,tag,float(aa),float(ee),float(la),a.height,a.samples)
    print('RESULT',json.dumps(report()),flush=True)
if __name__=='__main__':main()
