"""Local stdio link between the desktop and the unmodified B checkout.
Inputs are length-delimited ZIP bytes and, after segmentation, one line of
confirmed view names. Neither a server nor an externally supplied script runs.
"""
import sys, os, time, json, threading, base64, struct
from pathlib import Path

def emit(kind, **data):
    print('LS7|' + json.dumps(dict(kind=kind, **data), ensure_ascii=True, separators=(',', ':')), flush=True)

def main():
    action, side, mode, quality = sys.argv[1:5]
    if action not in ('read','model') or side not in ('left','right','skip') or mode not in ('auto','bottle') or quality not in ('normal','fine'):
        raise ValueError('建模选项有误')
    repo = Path.cwd()
    kit = repo / 'LightStage-B' / 'work' / 'auto3d'
    sys.path.insert(0, str(kit))
    from capture_bridge import load_capture, LIMIT
    stream = sys.stdin.buffer
    length, = struct.unpack('<I', stream.read(4))
    if not 0 < length <= LIMIT:
        raise ValueError('请导入 48 MiB 以内的 A 素材包')
    raw = stream.read(length)
    if len(raw) != length:
        raise ValueError('素材包传输不完整')
    rec = load_capture(raw)
    del raw
    if action == 'read':
        emit('checked', views=list(rec['photos']), direction=rec['direction'],
             sample=rec['sample'], skipped=rec['skipped'])
        return
    photos = {}
    for key, uri in rec['photos'].items():
        if key == 'side':
            if side == 'skip':
                continue
            key = side
        photos[key] = base64.b64decode(uri.split(',',1)[1],validate=True)
    del rec
    import service as b
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError('没有可用的 NVIDIA CUDA 设备。请选轮廓草模或在已配置的电脑上建模。')
    emit('stage', step='weights', caption='正在校验本地混元和分割权重')
    b.init()
    if b.STATE['phase'] != 'ready':
        raise RuntimeError(b.STATE['caption'])
    import shutil, secrets
    if shutil.disk_usage(b.OUT).free < 400 * 1024**2:
        raise RuntimeError('至少需要 400 MB 可用空间')
    job = b.OUT / (time.strftime('%Y%m%d_%H%M%S') + '_' + secrets.token_hex(3))
    job.mkdir()
    b.change(phase='prepare',began=time.monotonic(),job=job.name,mode=mode,quality=quality)
    emit('stage',step='segment',caption='正在检测照片中的主体')
    b.prepare(job,photos,mode,False,quality)
    emit('masks',job=job.name,views=list(b.STATE['masks']),problem=b.STATE['problem'])
    selected = stream.readline(120).decode('ascii').strip().split(',')
    if selected == ['cancel'] or selected == ['']:
        emit('cancel')
        return
    if not set(selected) <= set(b.STATE['masks']) or 'front' not in selected:
        raise ValueError('请保留有效正面')
    keys=[k for k in b.DIRECTIONS if k in selected]
    done=threading.Event()
    def status():
        while not done.wait(1):
            snap=b.snapshot()
            if snap.get('phase') in ('generate','finish'):
                emit('stage',step=snap['phase'],caption=snap.get('caption','建模中'),progress=round(100*snap['value']))
    th=threading.Thread(target=status,daemon=True)
    th.start()
    try:
        b.generate(job,keys,mode,quality)
    finally:
        done.set()
        th.join(2)
    emit('model',job=job.name,views=keys,blend=bool(b.STATE['report'].get('blend')))

if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        emit('error',message=(str(exc) or type(exc).__name__)[:280])
        sys.exit(1)
