"""Regional colour QA. Measures sRGB phone and renderer output.
This is neither a calibrated colorimeter reading nor a geometric accuracy score.
"""
from local_env import *
from PIL import Image
from skimage.color import rgb2lab,deltaE_ciede2000
import numpy as np, argparse,math
GS=BASE.parents[1]/'outputs/GS7'
# Boxes are fractions of the front silhouette height and full body width.
# In a CG render use the same lens, camera, lamp, samples and white balance.
zones={
 'hood':(-.14,.14,.016,.068),
 'skirt':(-.16,.16,.091,.112),
 'knurl':(-.209,.209,.144,.194),
 'dry':(-.351,.351,.254,.343),
 'through':(-.388,.394,.496,.64),
 'fluid':(-.406,.398,.645,.693),
 'low':(-.37,.37,.862,.924),
 'foot':(-.35,.35,.944,.977),
 'white':(-.142,.105,.4,.429),
 'petals':(-.26,.097,.741,.794)
}
def stats(p,pos=None):
    im=np.asarray(Image.open(p).convert("RGB"),dtype=float)
    h,w=im.shape[:2]
    if pos is None:
        if p.name=='RealFront.png':pos=[394,80,957,191]
        else:pos=[w*.5,h*.09,h*.84,h*.167]
    x,y,hh,ww=pos
    data={}
    for key,(l,r,t,b) in zones.items():
        px=im[round(y+hh*t):round(y+hh*b),round(x+ww*l):round(x+ww*r)].reshape(-1,3)
        lum=px@[.28,.60,.12]
        if key in ('white','petals'):px=px[lum>=np.quantile(lum,.64)]
        else:px=px[(lum<=np.quantile(lum,.79))&(lum>=np.quantile(lum,.09))]
        data[key]=list(map(int,np.rint(np.median(px,axis=0))))
    return data
def error(measured,real):
    def lab(d):return rgb2lab(np.array(list(d.values()))/255.)
    return {k:round(float(v),2) for k,v in zip(real,deltaE_ciede2000(lab(measured),lab(real)))}
def main():
    p=argparse.ArgumentParser()
    p.add_argument('paths',nargs='+',type=Path);p.add_argument('--out',type=Path)
    p.add_argument('--ref',type=Path,default=GS/'validation/RealFront.png')
    p.add_argument('--pos',type=float,nargs=4)
    a=p.parse_args()
    ref=stats(a.ref)
    result=dict(frame=a.ref.name,regions=zones,phone=ref,renders=[])
    print('zone       phone RGB    |  render RGB    delta E00')
    for f in a.paths:
        test=stats(f,a.pos);res=error(test,ref)
        print(f.name,f.parent.name)
        for n,v in test.items():print('%-10s%-16s| %-16s%5.2f'%(n,str(ref[n]),str(v),res[n]))
        m=round(float(np.mean(list(res.values()))),2)
        print('Mean regional median error',m)
        result['renders'].append(dict(name=f.name,container=f.parent.name,samples=test,regional_delta_E00=res,mean=m))
    if a.out:write_json(a.out,result)
if __name__=='__main__':main()
