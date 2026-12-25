from pathlib import Path
import json,hashlib
ROOT=Path(__file__).resolve().parent
def digest(file):
    with file.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def verify(full=True):
    records=json.loads((ROOT/'weights.json').read_bytes())
    for name,item in records['source'].items():
        p=ROOT/'vendor'/name
        data=p.read_bytes()
        actual=hashlib.sha1(('blob %d'%len(data)).encode()+bytes([0])+data).hexdigest()
        if actual!=item:raise ValueError('Source hash mismatch: '+name)
    print('Official source files matched',len(records['source']))
    for name,item in records['model'].items():
        path=ROOT/'models'/name
        part=path.with_name(path.name+'.part')
        file=part if not path.is_file() and part.is_file() else path
        if file.stat().st_size!=item['size'] or ((full or name!='mv.safetensors') and digest(file)!=item['sha256']):raise ValueError('Weight mismatch: '+name)
        if file==part:part.rename(path)
        print('OK',name,item['size'])
if __name__=='__main__':verify()
