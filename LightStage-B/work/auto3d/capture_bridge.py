"""Import the sibling capture assistant's v2 export. No archive member is extracted."""
import base64
from importlib.util import module_from_spec, spec_from_file_location
from io import BytesIO
from pathlib import Path
from zipfile import BadZipFile, ZipFile, ZIP_STORED, ZIP_DEFLATED
from zlib import error as ZlibError

LIMIT = 48 * 1024 * 1024
READER = Path(__file__).resolve().parents[3] / 'LightStage-A' / 'receive_capture.py'


def load_capture(raw):
    if not READER.is_file():
        raise ValueError('请将 LightStage-A 和 LightStage-B 保存在同一目录下，或解压后手动添加照片。')
    if not 1 <= len(raw) <= LIMIT:
        raise ValueError('交接包过大或为空。可解压后逐张添加照片。')
    spec = spec_from_file_location('lightstage_capture_reader', READER)
    reader = module_from_spec(spec)
    spec.loader.exec_module(reader)
    try:
        with ZipFile(BytesIO(raw)) as archive:
            items = archive.infolist()
            if not 2 <= len(items) <= 5 or sum(i.file_size for i in items) > LIMIT:
                raise ValueError('交接包解压后不得超过 48 MiB，较大照片请单独导入。')
            if any(i.flag_bits & 1 or i.compress_type not in (ZIP_STORED, ZIP_DEFLATED) for i in items):
                raise ValueError('请使用 A 模块直接导出的 ZIP。')
        meta, images = reader.read_capture(BytesIO(raw))
        if 'front' not in images:
            raise ValueError('B 需要一张正面，请在 A 补拍后重新导出。斜侧面不能代替正面。')
        # A's side tag alone is unsigned. Only known synthetic cameras have a
        # calibrated direction. Do not infer a left/right pose from the label.
        side = next((r for r in meta['images'] if r['view'] == 'side'), {})
        direction = None
        if side.get('source') == 'synthetic_blender' and side.get('pose_source') == 'known':
            direction = {90: 'right', -90: 'left', 270: 'left'}.get(side.get('azimuth_deg'))
        photos = {}
        for view in ('front', 'side', 'back'):
            if view not in images:
                continue
            buf = images[view]
            mime = 'image/png' if buf.startswith(b'\x89PNG') else 'image/jpeg'
            photos[view] = 'data:' + mime + ';base64,' + base64.b64encode(buf).decode('ascii')
        return dict(photos=photos, direction=direction, sample=bool(meta['sample_only']),
                    skipped=sorted(set(images) - set(photos)))
    except (BadZipFile, ZlibError, KeyError, ValueError, TypeError, AttributeError, EOFError,
            IndexError, RuntimeError, OverflowError, OSError) as exc:
        if isinstance(exc, ValueError) and str(exc).startswith(('交接包', 'B 需要', '请使用 A')):
            raise
        raise ValueError('无法读取交接包，请直接选择 A 模块导出的有效 ZIP。') from exc
