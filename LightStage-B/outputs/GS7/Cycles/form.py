"""Procedural editable bottle assembly in real-world scale, using the recovered section parameters."""
from pathlib import Path
import sys, json, math, os, argparse
import bpy,bmesh
from math import sin,cos,pi,sqrt
from mathutils import Vector
import numpy as np
ROOT=Path(__file__).resolve().parent
AUTO=('--asset-folder' in sys.argv and '--' in sys.argv and sys.argv.index('--asset-folder')>sys.argv.index('--'))
D=Path(sys.argv[sys.argv.index('--asset-folder')+1]).resolve() if AUTO else ROOT/'studio'
if not AUTO:D.mkdir(exist_ok=True)
CONFIG=json.loads(((D if AUTO else ROOT)/'bottle.json').read_text(encoding='utf8'))
DATA=json.loads((D/'shell-fit.json').read_bytes())
CROSS=np.asarray(DATA['displacement'],dtype=float)
ZMAP=np.asarray(DATA['z'],dtype=float)
assert CROSS.shape==(56,192) and np.isfinite(CROSS).all() and abs(CROSS).max()<.014
def deviation(t,z):
    if z<=ZMAP[0] or z>=ZMAP[-1]:return .0
    th=(.5+t/(2*pi))*192.-.5
    iz=(z-ZMAP[0])*55./(ZMAP[-1]-ZMAP[0])
    k=min(54,int(iz));u=math.floor(th);w=th-u;f=iz-k
    dr=(1.-f)*((1-w)*CROSS[k,u%192]+w*CROSS[k,(u+1)%192])+f*((1-w)*CROSS[k+1,u%192]+w*CROSS[k+1,(u+1)%192])
    return dr*min(1.,(z-ZMAP[0])/.31,(ZMAP[-1]-z)/.31)
S=CONFIG['unit_m'];Z0=CONFIG['zMin'];A,B=CONFIG['outer']
C=CONFIG
MATERIALS={};PARTS=[]
def meter(p):return (S*p[0],S*p[1],S*(p[2]-Z0))
def scene_new():
    if not bpy.app.background:raise RuntimeError('This builder must run headless in a clean factory scene')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene;sc.name='LightStage • 实物光学工作台'
    sc.unit_settings.system='METRIC';sc.unit_settings.length_unit='MILLIMETERS'
    sc.unit_settings.scale_length=1.
    sc['来源']='本次照片和混元初模约束的喷雾瓶模板' if AUTO else '本地两段视频的多视角标定、印刷重投影及几何估计'
    sc['校准限制']=C['notes']
    sc['物理说明']='PET 与空气、PET 与液体使用不同相对 IOR。透明液体侧壁只承载体吸收，液面单独折射。'
    return sc
def coll(name):
    c=bpy.data.collections.new(name);bpy.context.scene.collection.children.link(c);return c
def placeholder(key):
    if key not in MATERIALS:
        m=bpy.data.materials.new('LS · '+key)
        col=(.21,.65,.70,1.) if key.startswith('泵') else (.12,.49,.55,1.)
        if '液' in key:col=(.08,.36,.50,1.)
        if '管' in key:col=(.81,.90,.92,1.)
        m.diffuse_color=col;MATERIALS[key]=m
    return MATERIALS[key]
def addmesh(name,c,verts,faces,keys,ids,uvs=None,flat=()):
    m=bpy.data.meshes.new(name+' · 面');m.from_pydata(verts,[],faces);m.validate();m.update()
    assert len(m.polygons)==len(ids),(name,len(m.polygons),len(ids))
    ob=bpy.data.objects.new(name,m);c.objects.link(ob);ob['LightStage']=True
    # One volume per object. Separate material slots for the same volume
    # can leave an unbalanced volume stack on transmission paths.
    flags={'瓶壁 · 空气界面':('LS_Ink','LS_Wet'),'液体 · 吸收体边界':('LS_Meniscus',)}.get(keys[0],())
    if flags:
        for i,tag in enumerate(flags,1):
            attr=m.attributes.new(tag,'FLOAT','FACE')
            attr.data.foreach_set('value',(np.asarray(ids)==i).astype(np.float32))
        ids=[0]*len(ids)
        keys=['瓶壁 · 实拍印刷与介质' if len(flags)==2 else '液体 · 浸液吸收与液面']
    for k in keys:m.materials.append(placeholder(k))
    for f,i in zip(m.polygons,ids):f.material_index=i;f.use_smooth=True
    for i in flat:m.polygons[i].use_smooth=False
    if uvs:
        for lname,pairs in uvs.items():
            layer=m.uv_layers.new(name=lname)
            arr=np.asarray(pairs,np.float32).ravel()
            assert len(arr)==len(m.loops)*2
            layer.data.foreach_set('uv',arr)
    bm=bmesh.new();bm.from_mesh(m);bm.normal_update()
    assert all(e.is_manifold for e in bm.edges),(name,'open')
    if bm.calc_volume(signed=True)<0.:
        bm.faces.ensure_lookup_table()
        bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
        bm.to_mesh(m)
    bm.free();m.update()
    PARTS.append(ob)
    return ob
def mesh_profile(name,col,profile,keys,n=144,matid=None,warp=None,close=False,uv=False):
    """Profile entries travel from outside bottom upward, then back along the inside for hollow parts."""
    vs=[];faces=[];ids=[];flat=[]
    maps={'喷头纹理':[]} if uv=='pump' else ({'正面印刷':[],'背面印刷':[]} if uv else {})
    for j,row in enumerate(profile):
        z,rx=row[:2];ry=rx if len(row)<3 else row[2]
        for i in range(n):
            t=2*pi*i/n
            v=(rx*sin(t),-ry*cos(t),z)
            if warp:v=warp(v,t,j)
            vs.append(meter(v))
    for j in range(len(profile) if close else len(profile)-1):
        jj=(j+1)%len(profile)
        idx=matid(j,profile[j],profile[jj]) if matid else 0
        for i in range(n):
            k=(i+1)%n
            faces.append((j*n+i,j*n+k,jj*n+k,jj*n+i));ids.append(idx)
            for layer,az in zip(maps,(0.,pi)):
                m=(2*pi*(i+.5)/n-az+pi)%(2*pi)-pi
                for t,l in [(m-pi/n,j),(m+pi/n,j),(m+pi/n,jj),(m-pi/n,jj)]:
                    if uv=='pump':maps[layer].append((.5+t/(2*pi),(profile[l][0]-3.)/2.1))
                    else:maps[layer].append((.5+t/2.24,(profile[l][0]+4.55)/7.))
    if not close:
        for j,sign in [(0,-1),(len(profile)-1,1)]:
            k=list(range(j*n,j*n+n))[::sign]
            flat.append(len(faces));faces.append(k)
            ids.append(matid(j,profile[j],profile[j]) if matid else 0)
            for key in maps:maps[key].extend(([(.5,.94)] if uv=='pump' else [(-1.,-1.)])*n)
    ob=addmesh(name,col,vs,faces,keys,ids,maps,flat)
    return ob
def square_round(z0,z1,r,bevel=.015):
    d=min(bevel,r*.19,(z1-z0)*.37)
    return [(z0,r-d*1.4),(z0,r-d),(z0+d*.30,r-d*.29),(z0+d,r),(z1-d,r),(z1-d*.30,r-d*.29),(z1,r-d),(z1,r-d*1.4)]
def form():
    shell=coll('01 · 瓶体和印刷')
    liquid=coll('02 · 液体和吸管')
    pump=coll('03 · 压泵组件')
    hood=coll('04 · 半透帽')
    o=.037
    top=C['zTop'];l=C['level'];zlow=Z0+C['baseThick']
    aw=A-C['wall'];bw=B-C['wall']
    # Base dimple, contact ring, rounded wall/shoulder, neck, inner surface.
    p=[(-4.915,.096,.082),(-4.931,.34,.29),(-4.954,.63,.511),(-4.978,A-.247,B-.247),(-4.998,A-.195,B-.195),(-5.,A-.165,B-.165)]
    for t in np.linspace(-pi*.5,0.,11):
        b=.121*(1-cos(t))
        p.append((-5+.121+.121*sin(t),A-b,B-b))
    iwall=len(p)-1
    for zz in np.linspace(-4.79,top-.224,78):p.append((zz,A,B))
    iend=len(p)-1
    for t in np.linspace(0,pi*.5,10):
        b=.136*(1-cos(t));p.append((top-.201+.128*sin(t),A-b,B-b))
    p+=[(top-.052,A-.185,B-.185),(top-.025,.66,.56),(top+.002,.49,.47),(top+.018,.445,.445),(top+.038,.424),(top+.063,.413),(3.60,.412),(3.623,.402),(3.628,.375),(3.625,.354),(3.612,.342),(3.07,.342),(3.00,.358),(2.973,.397),(2.961,.488,.463),(2.928,.682,.592)]
    for t in np.linspace(pi*.5,0,10):
        b=.101*(1-cos(t));p.append((C['innerZ']-.179+.112*sin(t),aw-b,bw-b))
    itop=len(p)-1
    for zz in np.linspace(2.778,l+C['meniscus'],max(3,round((2.778-l)*10))):p.append((zz,aw,bw))
    iwet=len(p)-1
    wet_z=np.linspace(l-.065,-4.69,max(3,round((l+4.69)*10)))
    for zz in wet_z:p.append((zz,aw,bw))
    ibot=len(p)
    for t in np.linspace(0,-pi*.5,10):
        b=.120*(1-cos(t));p.append((zlow+.120+.120*sin(t),aw-b,bw-b))
    p+=[(-4.846,.724,.585),(-4.838,.576,.452),(-4.817,.431,.33),(-4.790,.156,.129),(-4.789,.091,.074)]
    def shell_ripple(x,y,z,t,inside=False):
        a=(.86 if inside else 1.)*deviation(t,z)
        a+=.00107*sin(5*t+.8*z)+.00044*sin(11*t-.88*z)+.00016*sin(43*t+.46*z)+.0004*sin(8.*z+t)
        a*=min(1.,max(0.,(z+4.89)/.15),max(0.,(top-.095-z)/.23))
        return x*(1+a),y*(1+a)
    def wave(v,t,j):
        x,y,z=v
        if iwall<=j<=iend or itop<=j<ibot:
            x,y=shell_ripple(x,y,z,t,j>=itop)
        if iend<=j<=iend+13:
            # Very small non-axisymmetric shoulder molding at the collar.
            h=sin((j-iend)/13*pi)
            z+=h*(.0066*sin(4*t-.1)+.0051*cos(7*t+.5)+.0024*cos(13*t))
        if j<=iwall:
            w=min(1.,max(0.,(z+5)/.06))
            z+=.008*w*sin(8*t)*min(1.,math.hypot(x,y)/.35)
        return x,y,z
    def shade(j,a,b):
        if j>=iwet:return 2
        return 1 if iwall<=j<=iend else 0
    bottle=mesh_profile('01 透明瓶壁 · 椭圆截面',shell,p,['瓶壁 · 空气界面','瓶壁 · 正反印刷','瓶壁 · 浸液界面'],n=216,matid=shade,warp=wave,uv=True)
    mold=bottle.data.attributes.new('LS_Mold','FLOAT','FACE')
    mold.data.foreach_set('value',np.float32([max(0.,min(1.,(S*.77-f.center.z)/(S*.36))) for f in bottle.data.polygons]))
    bottle['壁厚估计_mm']=C['wall']*S*1000.
    bottle['折射率估计']=C['glassIor']
    # The wet wall represents PET/liquid refraction. Transparent sides below carry absorption only.
    gap=.0044;aw-=gap;bw-=gap
    q=[(-4.785,.091,.074),(-4.786,.156,.129),(-4.813,.431,.33),(-4.834,.576,.452),(-4.841,.724,.585)]
    for t in np.linspace(-pi*.5,0,10):
        b=.120*(1-cos(t));q.append((zlow+.124+.120*sin(t),aw-b,bw-b))
    q.extend([(zz,aw,bw) for zz in wet_z[::-1]])
    q+=[(l+.013,aw,bw),(l+.025,aw,bw)]
    med=len(q)-1
    for b in [.002,.006,.011,.019,.032,.052,.086,.138,.214,.33,.44,.61,min(.73,min(aw,bw)-.024)]:
        q.append((l+.025*math.exp(-b/.014),aw-b,bw-b))
    def men(v,t,j):
        x,y,z=v
        if 14<j<=med+4:x,y=shell_ripple(x,y,z,t,True)
        return x,y,z+(.0020*sin(9*t)+.0014*sin(17*t+1.3))*max(0.,1-abs(j-med)/5)
    li=mesh_profile('02 液体 · 水平弯月面',liquid,q,['液体 · 吸收体边界','液面 · 空气界面'],n=184,matid=lambda i,a,b:int(i>=med),warp=men)
    li['液面估计_mm']=(C['level']-Z0)*S*1000
    # Soft translucent hollow tube. Independently editable annular cross sections.
    pts=np.array(C['stem'],dtype=float)
    k=np.linspace(0,len(pts)-1,120);ix=np.minimum(np.floor(k).astype(int),len(pts)-2)
    f=(k-ix)[:,None]
    a=pts[np.maximum(ix-1,0)];b=pts[ix];c=pts[ix+1];d=pts[np.minimum(ix+2,len(pts)-1)]
    centers=.5*((2*b)+(c-a)*f+(2*a-5*b+4*c-d)*f*f+(-a+3*b-3*c+d)*f**3)
    tangent=np.gradient(centers,axis=0);tangent/=np.linalg.norm(tangent,axis=1,keepdims=True)
    rx=np.cross(tangent,[0.,1.,0.]);rx/=np.linalg.norm(rx,axis=1,keepdims=True)
    ry=np.cross(tangent,rx)
    rings=len(centers);vv=[];ff=[];ids=[];n=40
    for layer,rr in enumerate([C['tubeRadius'],C['tubeRadius']*.73]):
        for j in range(rings):
            for i in range(n):
                t=2*pi*i/n
                vv.append(meter(centers[j]+rr*(cos(t)*rx[j]+sin(t)*ry[j])))
        for j in range(rings-1):
            for i in range(n):
                u=(layer*rings+j)*n
                l0=u+i; l1=u+(i+1)%n
                face=(l0,l1,l1+n,l0+n)
                ff.append(face if not layer else face[::-1]);ids.append(int(centers[j,2]<l))
    for j in (0,rings-1):
        for i in range(n):
            u=j*n;h=rings*n;i0=u+i;i1=u+(i+1)%n
            face=(i0,i1,i1+h,i0+h)
            ff.append(face if j else face[::-1]);ids.append(int(j!=0))
    tube=addmesh('03 软管 · 中空曲线',liquid,vv,ff,['吸管 · 空气段','吸管 · 浸入段'],ids)
    tube['轨迹说明']='模板近似，尚未测量吸管' if AUTO else '根据多视角中线估计，底部受折射影响，位置不唯一'
    # Hollow socket and skirt clear the neck and the dip tube. Keep a small
    # gap between transparent parts, including the underside of the stepped
    # cap, to avoid conflicting refraction interfaces at the thread.
    connector=[(2.06,.085),(2.063,.095),(2.092,.101),(2.136,.106),(2.55,.106),(2.603,.137),(2.643,.154),(2.91,.154),(2.925,.185),(3.10,.183),(3.13,.170),(3.13,.042),(2.398,.042),(2.351,.069),(2.060,.078)]
    mesh_profile('04 插管接头',pump,connector,['泵 · 乳白芯'],n=96,close=True)
    lock=square_round(3.093,3.119,.455,.008)+[(3.119,.426),(3.115,.421),(3.097,.421),(3.093,.426)]
    mesh_profile('05 锁紧底环',pump,lock,['泵 · 透明蓝'],n=128,close=True)
    def ribs(v,t,j):
        x,y,z=v
        if j>=10:return v
        f=min(1.,max(0.,(z-3.132)/.032),max(0.,(3.94-z)/.034))
        k=1+.0054*f*(cos(104*t)-.3*cos(208*t))
        k+=(min(.0083,max(-.0078,(3.53-z)*.017))+.0005*cos(5*t+z*3.))/max(.412,r)
        return (k*x,k*y,z)
    r=C['collarRadius']
    base=[(3.127,r-.014),(3.130,r-.006),(3.134,r),(3.146,r),(3.179,r),(3.895,r-.005),(3.930,r-.005),(3.953,r-.01),(3.965,r-.018),(3.969,r-.037),(3.969,.406),(3.959,.393),(3.916,.393),(3.900,.438),(3.879,.467),(3.161,.468),(3.137,.468),(3.127,.477)]
    mesh_profile('06 防滑螺纹圈 · 104 纹',pump,base,['泵 · 齿纹蓝'],n=624,warp=ribs,close=True,uv='pump')
    core=[(3.128,.427),(3.129,.433),(3.148,.435)]
    for z in [3.24,3.435,3.632,3.821]:
        core.extend([(z-.070,.435),(z-.038,.441),(z-.026,.454),(z,.458),(z+.016,.455),(z+.042,.430)])
    core.extend([(3.878,.422),(3.900,.385),(3.914,.376),(3.941,.376),(3.945,.359),(3.945,.194),(3.927,.188),(3.701,.188),(3.669,.207),(3.644,.351),(3.641,.417),(3.158,.417),(3.128,.421)])
    mesh_profile('07 螺口和定位圈',pump,core,['泵 · 透明蓝'],n=144,close=True)
    mesh_profile('08 主阀座',pump,square_round(3.948,4.297,.278,.02),['泵 · 芯座'],n=112)
    mesh_profile('09 中央阀芯',pump,square_round(4.301,4.448,.137,.009),['泵 · 乳白芯'],n=88)
    pr=min(.254,C['tipRadius']*.710)
    mesh_profile('10 按压头',pump,[(4.451,.157),(4.458,.170),(4.63,.17),(4.647,pr-.021),(4.68,pr),(4.85,pr),(4.863,pr-.017),(4.869,pr-.048)],['泵 · 芯座'],n=116)
    ang=math.radians(C['nozzleAngle']);axis=Vector((sin(ang),-cos(ang),0))
    outer=min(.333,C['tipRadius']*.877)
    for k,(name,radius,lo,hi,material) in enumerate([('11 喷头',.074,pr+.001,outer-.017,'泵 · 芯座'),('12 喷口',.037,outer-.015,outer,'喷孔')]):
        length=hi-lo;dist=(hi+lo)*.5
        nozzle=mesh_profile(name,pump,square_round(-5-length/2,-5+length/2,radius,.003),[material],n=64)
        nozzle.location=Vector((0,0,S*(4.754-Z0)))+axis*(dist*S)
        nozzle.rotation_mode='QUATERNION';nozzle.rotation_quaternion=axis.to_track_quat('Z','Y')
    cap=[(3.973,.406),(3.981,.417),(4.263,.417),(4.283,.414),(4.291,.407),(4.295,.367),(4.301,.357),(4.327,.355),(4.884,.354),(4.962,.353),(4.992,.346),(5.0,.324),(5.0,.256),(5.0,.055),(4.966,.055),(4.966,.239),(4.961,.308),(4.954,.32),(4.929,.324),(4.361,.324),(4.287,.327),(4.269,.344),(4.26,.383),(4.245,.387),(3.985,.387),(3.976,.391)]
    if AUTO:
        def cap_radius(z,r):
            w=min(1.,max(0.,(z-4.26)/.067))
            return r*((1.-w)*C['ringRadius']/.417+w*C['tipRadius']/.355)
        cap=[(z,cap_radius(z,r)) for z,r in cap]
    def slant(v,t,j):
        x,y,z=v
        return x,y,z+min(1.,max(0.,(z-4.60)/.32))*.19*(x*sin(ang)-y*cos(ang))
    # Capped shell has two filled center polygons. Indices near the bottom make an annular lip.
    cap=cap[14:]+cap[:14]
    mesh_profile('13 喷头外罩 · 斜顶',hood,cap,['外罩 · 透明蓝'],n=156,warp=slant,close=False,uv='pump')
    bpy.context.view_layer.update()
def starter():
    sc=scene_new();form()
    return sc
def report():
    return {'parts':len(PARTS),'verts':sum(len(o.data.vertices)for o in PARTS),'polygons':sum(len(o.data.polygons)for o in PARTS),'metres':S,'blender':list(bpy.app.version)}
if __name__=='__main__':
    starter()
    sc=bpy.context.scene
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(D/'block.blend'),compress=True)
    folder=Path.home()/'.codex/skills/scenario-blender-expert/scripts'
    if folder.exists():
        sys.path.insert(0,str(folder));import bx_review,bx_audit
        result=bx_audit.deliverable(PARTS,profile='render')
        (D/'block-audit.json').write_text(json.dumps(result,indent=2,ensure_ascii=False,default=str),'utf8')
        print('GATE',result['pass'],str(result['errors'])[:750])
        bx_review.review(PARTS,str(D/'review'),views=('front','right','threequarter','low'),modes=('silhouette','matcap','wire'),res=340)
    print('RESULT',json.dumps(report()),flush=True)
