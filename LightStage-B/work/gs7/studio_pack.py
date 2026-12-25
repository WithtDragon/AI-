"""Build LightStage's offline optical viewer from real extracted ink and shared model parameters."""
from pathlib import Path
import math,json,base64,argparse,hashlib
BASE=Path(__file__).resolve().parent
D=BASE/'studio'
OUT=BASE.parents[1]/'outputs'/'GS7'
def read(f):return (BASE/f).read_text('utf-8-sig')
def gl(v):
    if isinstance(v,(tuple,list)):return f'vec{len(v)}('+','.join(gl(x) for x in v)+')'
    return str(float(v))
def assemble(final=False,asset=None,output=None):
    data=Path(asset) if asset else D
    def embed(f):return 'data:image/png;base64,'+base64.b64encode((data/f).read_bytes()).decode('ascii')
    c=json.loads((data/'bottle.json').read_bytes()) if asset else json.loads(read('bottle.json'))
    ang=math.radians(c['nozzleAngle'])
    cap=c.get('capColor',[.18,.67,.74])
    dry=c.get('bodyColor',[.38,.91,1.])
    aqua=max(0.,min(1.,(min(cap[1:])-cap[0])/.34,(min(dry[1:])-dry[0])/.4))
    cap=[max(.02,(x/max(cap))**1.8) for x in cap]
    body=[max(.027,x**1.72) for x in c.get('bodyColor',[.38,.91,1.])]
    v=dict(R=c['outer'],AQUA=aqua,CUSTOM=float(asset is not None),CAP_HUE=cap,BODY_HUE=body,TOP=c['zTop'],INZ=c['innerZ'],BASE=c['zMin']+c['baseThick'],WALLIOR=c['glassIor'],
      MEN=c['meniscus'],ROUNDV=(c['baseRound'],c['topRound']),ART=c['markRange'],TR=c['tubeRadius'],SPRAY=[math.sin(ang),-math.cos(ang)],
      COLLAR=c['collarRadius'],LOCKZ=c['collarZ'],RING=c['ringRadius'],RINGZ=c['ringZ'],TIP=c['tipRadius'],
      WALL_COEF=c.get('wallAttenuation',[9.65,1.36,.574]),
      LIQ_COEF=c.get('liquidAttenuation',[.505,.073,.014]))
    defs=[f'const {"float" if isinstance(val,(float,int)) else "vec"+str(len(val))} {k}={gl(val)};' for k,val in v.items()]
    defs.append(f'const int NT={len(c["stem"])};')
    defs.append('const vec3 PTS[NT]=vec3[NT]('+','.join(gl(p) for p in c['stem'])+');')
    fragment='\n'.join(read(f) for f in ['room.glsl','solid.glsl','head.glsl']).replace('// !dimensions!', '\n'.join(defs))
    html=read('studio.html')
    if asset:
        import re
        html=html.replace('驱蚊花露水','喷雾瓶 · 自动拟合').replace('190 mL','推断比例')
        html=html.replace('两段手机视频','导入照片与瓶型先验').replace('「实拍 3DGS」在同目录单独打开，保留原现场光影。两种显示方式使用不同数据。精细出图请用随附 Blender 场景及 Cycles。','本页使用规则直身喷雾瓶模板和观测比例。泵头结构、雾度、液面、材质与背面细节包含推断。原始模型网格单独保存。')
        html=re.sub('<a href="LightStage_360.html".*?</a>','',html)
        html=html.replace("LightStage.Spray190/1","LightStage.SprayInferred/1")
    for key,data in {'style':read('studio.css'),'app':read('studio.js'),'optics':read('optics.js'),'frag':fragment,
                     'params':json.dumps(c,ensure_ascii=False).replace('<','\\u003c'),'front':embed('front.png'),'back':embed('back.png'),'slope':embed('slope.png'),'pump':embed('pump.png')}.items():
        pattern='<!--'+key+'-->'
        assert pattern in html,pattern
        html=html.replace(pattern,data)
    dest=OUT if final else BASE/'previews'
    dest.mkdir(parents=True,exist_ok=True)
    path=Path(output) if output else dest/'LightStage_Studio.html'
    if asset:html=html.replace('LightStage.Spray190/1','LightStage.SprayInferred/1')
    path.write_bytes(html.encode('utf-8'))
    print(path.name,path.stat().st_size,hashlib.sha256(path.read_bytes()).hexdigest())
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--final',action='store_true');assemble(p.parse_args().final)
