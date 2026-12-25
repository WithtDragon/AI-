"""Local product foregrounds from alpha or BiRefNet lite. No network."""
from local_env import *
import cv2 as cv, numpy as np, hashlib
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS=42000000
cv.setNumThreads(2)
SEG_SHA='5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333'
def load_photo(path):
    with Image.open(path,formats=['JPEG','PNG','WEBP','BMP']) as raw:
        if raw.width*raw.height>42000000 or min(raw.size)<40:raise ValueError('照片尺寸必须至少 40 像素，最大 4200 万像素。')
        raw=ImageOps.exif_transpose(raw)
        raw.thumbnail((2200,2200),Image.Resampling.LANCZOS)
        return np.array(raw.convert("RGBA"))
class Cutout:
    def __init__(self):
        self.engine=None
    def alpha(self,rgb):
        if self.engine is None:
            import onnxruntime as ort
            path=BASE/'models/segment.onnx'
            with path.open('rb') as f:
                if hashlib.file_digest(f,'sha256').hexdigest()!=SEG_SHA:raise ValueError('分割权重校验失败')
            opts=ort.SessionOptions();opts.intra_op_num_threads=6;opts.inter_op_num_threads=1
            opts.enable_cpu_mem_arena=True
            self.engine=ort.InferenceSession(str(path),sess_options=opts,providers=['CPUExecutionProvider'])
        arr=cv.resize(rgb,(1024,1024),interpolation=cv.INTER_LINEAR).astype(np.float32)/255.
        arr=(arr-np.float32([.485,.456,.406]))/np.float32([.229,.224,.225])
        data=np.ascontiguousarray(arr.transpose(2,0,1)[None])
        mask=self.engine.run(None,{self.engine.get_inputs()[0].name:data})[0][0,0]
        if not np.all(np.isfinite(mask)):raise ValueError('分割失败')
        if mask.min()<-.01 or mask.max()>1.01:mask=1./(1.+np.exp(-mask.clip(-25.,25.)))
        return cv.resize(mask,(rgb.shape[1],rgb.shape[0]),interpolation=cv.INTER_LINEAR)
    def run(self,rgba,mode='auto'):
        rgb=np.ascontiguousarray(rgba[:,:,:3]);h,w=rgb.shape[:2]
        direct=(rgba[:,:,3]<64).sum()>h*w*.015
        if direct:
            soft=rgba[:,:,3]/255.
        else:
            soft=self.alpha(rgb)
        # Select the largest coherent subject using a weak center prior.
        t=.4 if not direct else .095
        mask=(soft>=t).astype('uint8')
        r=max(1,round(min(h,w)*.004))
        if not direct:mask=cv.morphologyEx(mask,cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(r*2+1,r*2+1)))
        n,label,stat,cent=cv.connectedComponentsWithStats(mask)
        if n<2:raise ValueError('未能找到主体。请换用干净背景或带透明通道的 PNG。')
        penalty=(cent[1:,0]/w-.5)**2+(cent[1:,1]/h-.5)**2
        main=1+np.argmax(stat[1:,4]*np.exp(-1.3*penalty))
        x,y,ww,hh,pixels=stat[main].tolist()
        if pixels<.0035*h*w or ww<20 or hh<20:raise ValueError('主体太小，请靠近物体拍摄。')
        binary=(label==main).astype(np.uint8)*255
        if mode=='bottle':
            cv.drawContours(binary,cv.findContours(binary,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0],-1,255,-1)
            # Resolve clear walls only within a run of measured rows.
            valid=np.nonzero(binary.any(1))[0]
            left=np.argmax(binary[valid],axis=1);right=w-np.argmax(binary[valid,::-1],axis=1)
            for row,lo,hi in zip(valid,left,right):binary[row,lo:hi]=255
            a=cv.GaussianBlur(binary,(3,3),.57)
        elif direct:
            a=rgba[:,:,3].copy()
        else:
            allowed=cv.dilate(binary,np.ones((5,5),np.uint8))>0
            a=np.uint8(255*np.clip((soft-.06)/.90,0.,1.)*allowed)
        a[a<12]=0
        out=np.dstack([rgb,a]);out[a==0,:3]=0
        info={'method':'alpha' if direct else 'BiRefNet_lite','fill':mode=='bottle','box':[x,y,ww,hh],'size':[w,h],'fraction':round(float((a>127).mean()),5),'border':bool(x<3 or y<3 or x+ww>=w-3 or y+hh>=h-3)}
        if info['fraction']>.985:raise ValueError('图像没有清晰的背景。可改用透明 PNG。')
        return out,info
def existing_mask(path,mode):
    # Exact reuse for A/B comparisons. Inputs here are pre-checked output PNGs.
    with Image.open(path,formats=['PNG']) as im:
        if im.mode!='RGBA' or min(im.size)<40 or max(im.size)>2200 or im.is_animated:
            raise ValueError('请使用已确认的 RGBA 分割图。')
        arr=np.array(im)
    h,w=arr.shape[:2]
    a=arr[:,:,3]>127
    f=float(a.mean())
    if f<.0035 or f>.985:raise ValueError('分割图的主体面积异常。')
    y,x=np.where(a);l,t=int(x.min()),int(y.min());r,b=int(x.max())+1,int(y.max())+1
    if r-l<20 or b-t<20:raise ValueError('主体太小。')
    return arr,dict(method='existing_rgba',fill=mode=='bottle',box=[l,t,r-l,b-t],size=[w,h],fraction=round(f,5),border=l<3 or t<3 or r>=w-3 or b>=h-3)

def batch(paths,dest,mode='auto',progress=None,reuse=False):
    dest=Path(dest);dest.mkdir(exist_ok=True,parents=True)
    m=Cutout();info={};failures={};seen=set()
    for key,path in paths.items():
        if key not in DIRECTIONS:raise ValueError(key)
        if progress:progress(key)
        try:
            cut,record=existing_mask(path,mode) if reuse else m.run(load_photo(path),mode)
        except (OSError,ValueError,Image.DecompressionBombError) as e:
            if key=='front':raise ValueError('未得到正面主体。请检查照片、裁剪背景后再试。') from e
            failures[key]='角度未检出主体或照片无效。'
            continue
        digest=hashlib.sha256(cut.tobytes()).digest()
        if digest in seen:
            failures[key]='与已有角度完全相同。'
            continue
        seen.add(digest)
        info[key]=record
        Image.fromarray(cut).save(dest/(key+'.png'))
        print('FOREGROUND',key,record,flush=True)
    write_json(dest/'mask-info.json',info)
    write_json(dest/'rejected.json',failures)
    return info
if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser()
    p.add_argument('src',type=Path);p.add_argument('dest',type=Path);p.add_argument('--mode',choices=['bottle','auto'],default='auto')
    a=p.parse_args()
    batch({k:a.src/(k+'.png') for k in DIRECTIONS if (a.src/(k+'.png')).exists()},a.dest,a.mode)
