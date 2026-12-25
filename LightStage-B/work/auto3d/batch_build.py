"""Headless front, left, back, right inference for integration with another UI."""
from local_env import *
import argparse,time,secrets,shutil,hashlib,threading
from service import init,launch,generate,STATE,change,OUT
def main():
    arg=argparse.ArgumentParser(description=__doc__)
    for k in DIRECTIONS:arg.add_argument('--'+k,required=k=='front',type=Path)
    arg.add_argument('--mode',choices=('auto','bottle'),default='auto')
    arg.add_argument('--quality',choices=('normal','fine'),default='normal')
    arg.add_argument('--masks-only',action='store_true')
    arg.add_argument('--from-masks',action='store_true',help='Reuse checked RGBA PNG files from the input directory of an earlier job, skipping segmentation.')
    arg.add_argument('--accept-border',action='store_true')
    arg.add_argument('--json',action='store_true')
    a=arg.parse_args()
    paths={k:getattr(a,k) for k in DIRECTIONS if getattr(a,k)}
    for k,path in paths.items():
        if not path.is_file():raise FileNotFoundError(path)
    init()
    if STATE['phase']!='ready':raise RuntimeError(STATE['caption'])
    if shutil.disk_usage(OUT).free<400*1024**2:raise RuntimeError('请预留至少 400 MB 本机空间')
    job=OUT/(time.strftime('%Y%m%d_%H%M%S')+'_'+secrets.token_hex(3));job.mkdir()
    start=time.monotonic()
    print('OUTPUT',job,flush=True)
    change(phase='prepare',began=start,job=job.name)
    from cut import batch
    info=batch(paths,job/'input',a.mode,reuse=a.from_masks)
    failures=json.loads((job/'input'/'rejected.json').read_bytes())
    excluded=[k for k,v in info.items() if not a.accept_border and (v['border'] or v['fraction']<.013)]
    keys=[k for k in info if k not in excluded]
    if failures or excluded:print('EXCLUDED',failures,excluded,flush=True)
    if a.masks_only:
        print('MASKS',json.dumps(dict(job=job.name,accepted=keys,failures=failures,excluded=excluded)));return
    if 'front' not in keys:raise ValueError('正面轮廓触边或过小。请复核输出中的分割图后更换输入。')
    generate(job,keys,a.mode,a.quality)
    result=dict(job=job.name,seconds=round(time.monotonic()-start,2),views=keys,summary=STATE['summary'],report=STATE['report'])
    write_json(job/'result.json',result)
    if a.json:print(json.dumps(result,ensure_ascii=False))
    else:print('DONE',job/'Preview.html')
if __name__=='__main__':main()
