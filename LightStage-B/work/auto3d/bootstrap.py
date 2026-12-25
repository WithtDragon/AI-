"""Verify the pinned artifacts, or download missing artifacts with --download.
This script never sends photographs. It checks original Git blobs for every
upstream source file and SHA-256 for the exact weight/config files used here.
"""
from pathlib import Path
import urllib.request,urllib.error,hashlib,time,json,sys,argparse,shutil
ROOT=Path(__file__).resolve().parent
SEGMENT=(224005088,'5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333')
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def valid(p,size,token,git=False):
    if not p.is_file():return False
    if git:
        if p.stat().st_size>12*1024*1024:return False
        b=p.read_bytes()
        return hashlib.sha1(('blob %d'%len(b)).encode()+b'\0'+b).hexdigest()==token
    return p.stat().st_size==size and sha(p)==token
def get(path,links,size,token,download,git=False):
    path=path.resolve()
    if not path.is_relative_to(ROOT):raise ValueError('Path outside project')
    if path.exists():
        if not valid(path,size,token,git):raise ValueError('Unexpected contents. Existing file left intact: '+str(path))
        print('OK',path.relative_to(ROOT));return
    if not download:raise FileNotFoundError(str(path)+' is missing. Use --download to fetch the approved dependencies.')
    path.parent.mkdir(exist_ok=True,parents=True)
    part=path.with_suffix(path.suffix+'.download')
    if part.is_symlink():raise ValueError('Refusing symlink: '+str(part))
    if valid(part,size,token,git):
        part.rename(path);return
    ceiling=12*1024*1024 if git else size
    last='No URL was available'
    for n in range(3):
        for url in links:
            try:
                pos=part.stat().st_size if part.exists() and not git and part.stat().st_size<ceiling else 0
                headers={'Accept':'application/vnd.github.raw+json' if 'api.github.com/' in url else '*/*','User-Agent':'LightStage-Local-Setup/1.1','Accept-Encoding':'identity'}
                if pos:headers['Range']='bytes=%d-'%pos
                req=urllib.request.Request(url,headers=headers)
                with urllib.request.urlopen(req,timeout=180) as r:
                    if not r.geturl().casefold().startswith('https://'):raise ValueError('Unexpected redirect')
                    if r.status==200:pos=0
                    elif r.status!=206 or not r.headers.get('Content-Range','').startswith('bytes %d-'%pos):raise ValueError('Range response mismatch')
                    if not git and shutil.disk_usage(part.parent).free<size-pos+32*1024*1024:raise ValueError('Not enough free space')
                    with part.open('ab' if pos else 'wb') as dest:
                        while True:
                            buf=r.read(4*1024*1024)
                            if not buf:break
                            if dest.tell()+len(buf)>ceiling:raise ValueError('Unexpected download size')
                            dest.write(buf)
                            if size and size>10**7:print(path.name,round(dest.tell()/size*100,1),'%',end='\r',flush=True)
                if valid(part,size,token,git):
                    part.rename(path);print('Verified',path.name);return
                last='The upstream file is incomplete or has changed.'
            except (urllib.error.URLError,OSError,ValueError) as e:last=str(e)
        if n!=2:time.sleep(2**n)
    raise RuntimeError('Unable to obtain '+str(path.relative_to(ROOT))+'. '+last)
def main():
    p=argparse.ArgumentParser();p.add_argument('--download',action='store_true');a=p.parse_args()
    cfg=json.loads((ROOT/'weights.json').read_bytes())
    rid=cfg['repository']
    for name,token in cfg['source'].items():
        links=['https://api.github.com/repos/Tencent-Hunyuan/Hunyuan3D-2/git/blobs/'+token,
               'https://raw.githubusercontent.com/Tencent-Hunyuan/Hunyuan3D-2/'+rid+'/'+name]
        get(ROOT/'vendor'/name,links,None,token,a.download,True)
    keys=sorted(cfg['model'],key=lambda k:cfg['model'][k]['size'])
    for name in keys:
        f=cfg['model'][name]
        links=[base+f['path'] for base in ['https://modelscope.cn/models/Tencent-Hunyuan/Hunyuan3D-2mv/resolve/master/','https://huggingface.co/tencent/Hunyuan3D-2mv/resolve/main/']]
        get(ROOT/'models'/name,links,f['size'],f['sha256'],a.download)
    get(ROOT/'models'/'segment.onnx',[
        'https://modelscope.cn/models/onnx-community/BiRefNet_lite-ONNX/resolve/master/onnx/model.onnx',
        'https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model.onnx'],*SEGMENT,a.download)
    print('All pinned artifacts verified.')
if __name__=='__main__':main()
