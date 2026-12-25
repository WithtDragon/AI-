"""Local reconstruction helpers. All paths are relative to the experiment directory."""
import sys, os
from pathlib import Path
root=Path(__file__).resolve().parent
work=root.parent
project=work.parent
out=project/'outputs/GS7'
sys.path[:0]=[str(root/'deps'),str(work/'tgs-deps')]
os.environ['KMP_DUPLICATE_LIB_OK']='TRUE'
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OMP_NUM_THREADS']='4'
os.environ['MKL_NUM_THREADS']='4'
import cv2 as cv, numpy as np, json
cv.setNumThreads(2)
def read(i,clip='chair'):
    f=root/clip/f'{i:04d}.png'
    im=cv.imread(str(f))
    if im is None: raise FileNotFoundError(f)
    return im
def writej(p,a):
    p=Path(p)
    p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(a,ensure_ascii=False,indent=2,default=lambda a:a.tolist()),encoding='utf8')
    tmp.replace(p)
def readj(p):return json.loads(Path(p).read_text(encoding='utf8'))
def rough(im):
    b,g,r=cv.split(im.astype(np.int16))
    # Restrict to cyan. Close small gaps in clear plastic and through lettering.
    flag=((g-r>12)&(b-r>8)&(b-g>-36)&(g>42)&(b-g<24))
    tint=np.uint8(flag)*255
    kern=cv.getStructuringElement(cv.MORPH_ELLIPSE,(21,39))
    m=cv.morphologyEx(tint,cv.MORPH_CLOSE,kern)
    n,lab,stats,_=cv.connectedComponentsWithStats(m)
    if n<2:return np.zeros_like(tint),np.zeros(4,int)
    j=1+np.argmax(stats[1:,4]*np.minimum(1,stats[1:,3]/500))
    x,y,w,h=stats[j,:4]
    mask=(lab==j).astype(np.uint8)*255
    cnts,_=cv.findContours(mask,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)
    if cnts:cv.drawContours(mask,cnts,-1,255,-1)
    return mask,stats[j,:4]
