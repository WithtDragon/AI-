"""Offline desktop protocol tests, Python 3.10+, standard library only.

Run from the combined checkout: python -B LightStage-C/tests/pipeline_test.py
The real A reader and B capture bridge, prepare() and generate() are exercised.
Model availability, segmentation, inference and reconstruction are test doubles.
This test never loads weights, starts a server or produces a usable model.
"""
import base64
import hashlib
import io
import json
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import types
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
PIPE = ROOT / 'LightStage-C/desktop/pipeline.py'
KIT = Path('LightStage-B/work/auto3d')
BUILDS = Path('LightStage-B/outputs/GS7/builds')
SAMPLE = ROOT / 'exports/LightStage-soir07-73afddbfbb-v2.zip'


def _simulated_launch(script, args, job, logname):
    """Replace service.launch at the subprocess boundary in a throwaway tree."""
    if script == 'cut.py':
        src, dst, flag, mode = args
        assert flag == '--mode'
        dst.mkdir()
        masks = {}
        for image in sorted(Path(src).glob('*.png')):
            shutil.copyfile(image, dst / image.name)
            masks[image.stem] = dict(border=False, fraction=.28, box=[10, 10, 96, 140])
        (dst / 'mask-info.json').write_text(json.dumps(masks), encoding='utf8')
        (dst / 'rejected.json').write_text('{}', encoding='utf8')
        (job / 'test-mode.txt').write_text(mode, encoding='ascii')
    elif script == 'make_shape.py':
        assert args[:2] == [job / 'input', job]
        (job / 'test-args.json').write_text(json.dumps(args[2:]), encoding='utf8')
        (job / 'geometry.json').write_text('{"elapsed":0}', encoding='utf8')
        (job / 'Hunyuan_raw.glb').write_bytes(b'test marker only')
    elif script == 'reconstruct.py':
        assert args == [job / 'input', job, '--mode', (job / 'test-mode.txt').read_text()]
        (job / 'finish.json').write_text('{"blend":false,"optical":false}', encoding='utf8')
        for name in ('Preview.html', 'Photo_color.glb'):
            (job / name).write_bytes(b'test marker only')
    else:
        raise AssertionError('Unexpected launch: ' + script)


def simulate(encoded):
    # This function is called only by the isolated child Python interpreter.
    sys.path.insert(0, str(Path.cwd() / KIT))
    import service

    def init():
        service.OUT.mkdir(parents=True, exist_ok=True)
        service.change(phase='ready')

    fake = types.SimpleNamespace(cuda=types.SimpleNamespace(is_available=lambda: True))
    with patch.dict(sys.modules, {'torch': fake}), patch.object(service, 'launch', _simulated_launch), \
         patch.object(service, 'init', init):
        exec(base64.b64decode(encoded), {'__name__': '__main__'})


class DesktopProtocol(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = SAMPLE.read_bytes()
        cls.encoded = base64.b64encode(PIPE.read_bytes()).decode('ascii')
        with zipfile.ZipFile(SAMPLE) as z:
            cls.entries = {name: z.read(name) for name in z.namelist()}
        tmp = tempfile.TemporaryDirectory(prefix='lightstage-protocol-')
        cls.addClassCleanup(tmp.cleanup)
        cls.repo = Path(tmp.name)
        for filename in ['LightStage-A/receive_capture.py',
                         *(KIT / f for f in ('service.py', 'local_env.py',
                                             'verify_mv.py', 'capture_bridge.py'))]:
            dst = cls.repo / filename
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / filename, dst)

    def exchange(self, packet=None, *, side='right', mode='auto', quality='normal',
                 reply=None, length=None, error=False):
        packet = self.raw if packet is None else packet
        action = 'read' if reply is None else 'model'
        if action == 'read':
            code = "import base64;exec(base64.b64decode('%s'))" % self.encoded
        else:
            code = "import runpy;runpy.run_path(%r)['simulate'](%r)" % (
                str(Path(__file__).resolve()), self.encoded)
        cmd = [sys.executable, '-I', '-B', '-S', '-X', 'utf8', '-u', '-c',
               code, action, side, mode, quality]
        with subprocess.Popen(cmd, cwd=self.repo, stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
            timer = threading.Timer(15, proc.kill)
            timer.start()
            events = []
            try:
                proc.stdin.write(struct.pack('<I', len(packet) if length is None else length))
                proc.stdin.write(packet)
                proc.stdin.flush()
                if action == 'read':
                    proc.stdin.close()
                for line in proc.stdout:
                    if not line.startswith(b'LS7|'):
                        continue
                    event = json.loads(line[4:])
                    events.append(event)
                    if event['kind'] == 'masks':
                        # Do not prequeue approval. Wait for an actual masks event.
                        job = self.repo / BUILDS / event['job']
                        self.assertFalse((job / 'test-args.json').exists())
                        if reply:
                            proc.stdin.write((reply + '\n').encode('ascii'))
                        proc.stdin.close()
                status = proc.wait()
                errors = proc.stderr.read().decode('utf8', 'replace')
            finally:
                timer.cancel()
                if proc.poll() is None:
                    proc.kill()
        self.assertEqual(status, int(error), (events, errors))
        self.assertTrue(events, errors)
        self.assertEqual(events[-1]['kind'] == 'error', error, events)
        return events

    def test_real_export(self):
        self.assertEqual(self.exchange(), [dict(kind='checked', views=['front', 'side'],
                                                direction='right', sample=True, skipped=[])])

    def test_refuses_invalid_and_truncated_data(self):
        self.exchange(packet=b'invalid', error=True)
        self.exchange(packet=b'', length=48 * 1024**2 + 1, error=True)
        self.exchange(length=len(self.raw) + 1, error=True)
        bad = io.BytesIO()
        with zipfile.ZipFile(bad, 'w') as z:
            for name, data in self.entries.items():
                if name == 'capture.json':
                    meta = json.loads(data)
                    meta['status'] = 'not_ready'
                    data = json.dumps(meta).encode()
                z.writestr(name, data)
        self.exchange(packet=bad.getvalue(), error=True)

    def test_simulated_selection_and_result(self):
        for side, mode, quality, picked, expected in (
                ('right', 'auto', 'normal', 'front,right', ['front', 'right']),
                ('left', 'bottle', 'fine', 'front,left', ['front', 'left']),
                ('right', 'auto', 'normal', 'front', ['front']),
                ('skip', 'auto', 'normal', 'front', ['front'])):
            with self.subTest(side=side, picked=picked):
                events = self.exchange(side=side, mode=mode, quality=quality, reply=picked)
                self.assertEqual([e['kind'] for e in events if e['kind'] != 'stage'],
                                 ['masks', 'model'])
                self.assertTrue(any(e['kind'] == 'stage' for e in events))
                masks = next(e for e in events if e['kind'] == 'masks')
                self.assertEqual(masks['views'], ['front'] if side == 'skip' else ['front', side])
                self.assertEqual(masks['problem'], [])
                self.assertRegex(masks['job'], r'^\d{8}_\d{6}_[a-f0-9]{6}$')
                self.assertEqual(events[-1], dict(kind='model', job=masks['job'],
                                                  views=expected, blend=False))
                job = self.repo / BUILDS / masks['job']
                run = json.loads((job / 'run.json').read_bytes())
                self.assertEqual([run[k] for k in ('job', 'views', 'mode', 'quality')],
                                 [masks['job'], expected, mode, quality])
                for key in expected:
                    name = 'view_01_front.png' if key == 'front' else 'view_02_side.png'
                    self.assertEqual(run['inputs'][key],
                                     hashlib.sha256(self.entries['images/' + name]).hexdigest())
                steps, level = (32, 320) if quality == 'normal' else (42, 384)
                self.assertEqual(json.loads((job / 'test-args.json').read_bytes()),
                                 ['--steps', steps, '--resolution', level,
                                  '--views', *expected, '--verified'])

    def test_simulated_cancel_eof_and_invalid_selection(self):
        for reply in ('cancel', '', 'right', 'front,left'):
            with self.subTest(reply=reply):
                reject = reply not in ('cancel', '')
                events = self.exchange(reply=reply, error=reject)
                self.assertEqual(events[-1]['kind'], 'error' if reject else 'cancel')
                masks = next(e for e in events if e['kind'] == 'masks')
                job = self.repo / BUILDS / masks['job']
                self.assertFalse((job / 'test-args.json').exists())
                self.assertFalse((job / 'run.json').exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)
