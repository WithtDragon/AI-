"""Parse small declarative camera/lighting presets. This module never evaluates code."""
import json, math
from pathlib import Path
PLASTIC={'mm':.81,'rough':.112,'haze':42.,'density':100.,'tubeX':0.,'tubeY':0.,'yaw':0.}
BASE_CONFIG={**PLASTIC,'az':6.5,'elev':12.,'zoom':1.,'x':0.,'y':0.,'key':-36.,'power':100.,'size':100.,'temp':5700.,
             'ior':1.349,'level':.681,'room':0,'ink':True,'stem':True,'fluid':True}
RANGES={'tubeX':(-75.,75.),'tubeY':(-75.,75.),'yaw':(-180.,180.),'mm':(.4,1.14),'rough':(.025,.31),'haze':(0,100),'density':(20,200),'az':(0,360),'elev':(1.5,39),'zoom':(.65,3.4),'x':(-1,1),'y':(-1.7,1.7),'key':(-180,180),
        'power':(0,240),'size':(35,250),'temp':(2700,9000),'ior':(1,1.6),'level':(-4.1,2.73),'room':(0,2)}
def validate(data,expected='LightStage.Spray190/1'):
    if type(data) is not dict or data.get('format')!=expected:raise ValueError('Wrong LightStage preset format')
    d=data.get('parameters')
    if type(d) is dict:d={**PLASTIC,**d}
    if not isinstance(d,dict) or set(d)!=set(BASE_CONFIG):raise ValueError('Parameters missing or unknown')
    for key in BASE_CONFIG:
        v=d[key]
        if key not in RANGES:
            if type(v) is not bool:raise ValueError(key)
            continue
        a,b=RANGES[key]
        if type(v) not in [int,float] or not math.isfinite(v) or not a<=v<=b:raise ValueError(key)
    if type(d['room']) is not int:raise ValueError('room')
    ds=data.get('canvas')
    if type(ds)!=list or len(ds)!=2 or any(type(i)!=int or not 1<=i<=8192 for i in ds):raise ValueError('Canvas size')
    return d,ds
def read_preset(f,expected='LightStage.Spray190/1'):
    f=Path(f)
    if f.suffix.lower()!='.json' or not f.is_file() or f.stat().st_size>16384:raise ValueError('A LightStage rig JSON under 16 KiB is required.')
    return validate(json.loads(f.read_text(encoding='utf-8-sig')),expected)
def adjust_parts(c,d):
    points=[list(v) for v in c['stem']]
    # x moves right when seen from the front. Positive y goes behind the axis.
    # Both controls are percentages of the corresponding section semi-axis.
    a,b=c['outer'];z0=points[0][2];span=z0-points[-1][2]
    for row in points:
        w=max(0.,(z0-row[2])/span)**2.5
        x=row[0]/a+d['tubeX']*.01*w;y=row[1]/b+d['tubeY']*.01*w
        s=max(1.,math.hypot(x,y)/.78)
        row[0]=x*a/s;row[1]=y*b/s
    c.update(stem=points,nozzleAngle=c['nozzleAngle']+d['yaw'])
def color(k):
    v=k*.01
    r=1. if v<=66 else 1.292937*(v-60)**(-.13320476)
    g=.39008158*math.log(v)-.63184144 if v<=66 else 1.12989*(v-60)**(-.075515)
    b=1. if v>=66. else .5432068*math.log(v-10)-1.19625
    return tuple(min(1.,max(0.,x))**1.53 for x in (r,g,b))
def resolution(ds,h):
    aspect=ds[0]/ds[1]
    if not .12<=aspect<=6:raise ValueError('Window too narrow or wide. Please save the preset in a more usual window size.')
    h=min(h,round(3840/aspect))
    return max(4,round(h*aspect)),h
