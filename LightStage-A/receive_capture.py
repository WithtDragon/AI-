"""Read a LightStage A export without extracting it. Python 3.10+, standard library.
For example, run python receive_capture.py path/to/LightStage-capture-....zip
"""
from pathlib import Path
from zipfile import ZipFile
import json,sys,re

def read_capture(file):
    """Return the manifest and the compressed image bytes keyed by coarse view."""
    with ZipFile(file) as z:
        names=z.namelist()
        if not 2 <= len(names) <= 5 or len(set(names))!=len(names):
            raise ValueError('Unexpected number of files or repeated path')
        if z.getinfo('capture.json').file_size>200000:
            raise ValueError('Metadata too large')
        m=json.loads(z.read('capture.json'))
        if not (m['schema']=='lightstage.capture/2' and m['status']=='ready_for_trial'):
            raise ValueError('Input package is not ready')
        if len(m['images'])!=m['views_total'] or len(names)!=m['views_total']+1:
            raise ValueError('Image count mismatch')
        images={}
        seen=set()
        valid={'front','oblique','side','back','top'}
        for rec in m['images']:
            view=rec['view']
            path=rec['image_path']
            if view not in valid or view in images or path in seen or not re.fullmatch(r'images/view_\d\d_'+view+r'\.(?:jpg|png)',path):
                raise ValueError('Invalid or duplicate view path')
            if rec.get('holdout') is not False or rec.get('use_for_modeling') is not True:
                raise ValueError('Unexpected holdout image')
            if not (0<rec['width']<=3200 and 0<rec['height']<=3200 and 0<z.getinfo(path).file_size<=52_428_800):
                raise ValueError('Unexpected image size')
            if rec['source']=='user_import' and any(rec.get(k) is not None for k in ('camera_to_world','intrinsics','azimuth_deg','elevation_deg')):
                raise ValueError('Unexpected camera information on uncalibrated input')
            raw=z.read(path)
            if not raw.startswith(b'\x89PNG\r\n\x1a\n' if path.endswith('.png') else b'\xff\xd8\xff'):
                raise ValueError('Image signature mismatch')
            images[view]=raw
            seen.add(path)
        selected=set(images)
        if m['mode']=='draft':
            valid_input=bool(selected & {'front','oblique'})
        elif m['mode']=='shape':
            valid_input='front' in selected and bool(selected & {'side','oblique'})
        elif m['mode']=='strict':
            valid_input={'front','side'}<=selected
        else:
            valid_input=False
        if not valid_input or not set(m['requested_details'])<=selected:
            raise ValueError('Missing required directions')
        if any(f['source']=='synthetic_blender' for f in m['images'])!=bool(m['sample_only']):
            raise ValueError('Sample flag mismatch')
        return m,images

if __name__=='__main__':
    if len(sys.argv)!=2:
        raise SystemExit('用法  python receive_capture.py 导出的文件.zip')
    metadata,images=read_capture(Path(sys.argv[1]))
    print('仅用于联调' if metadata['sample_only'] else '用户导入的素材，来源由提交者确认')
    print('资产',metadata['asset_id'],'版本',metadata['version'],'输入约定',metadata['mode'])
    for i in metadata['images']:
        print(i['view'],i['view_source'],i['width'],'x',i['height'],len(images[i['view']]),'bytes')
    print('读取完成。将 images 传给 B 的建模程序即可。')
