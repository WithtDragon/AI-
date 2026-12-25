"""Run with Python 3.10+; no model weights, browser or GPU are needed."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parent
DEMO = ROOT / 'demo'
SAMPLE = ROOT.parent / 'exports' / 'LightStage-soir07-73afddbfbb-v2.zip'
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / 'work' / 'auto3d'))
from capture_bridge import load_capture


def variant(views):
    # Simulate uncalibrated metadata using only the repository's synthetic bytes.
    stream = BytesIO()
    with ZipFile(SAMPLE) as sample, ZipFile(stream, 'w', ZIP_DEFLATED) as out:
        doc = json.loads(sample.read('capture.json'))
        doc.update(views_total=len(views), mode='draft', sample_only=False)
        parents = doc['images']
        doc['images'] = []
        for i, view in enumerate(views):
            row = parents[min(i, 1)].copy()
            body = sample.read(row['image_path'])
            row.update(view=view, source='user_import', view_source='manual',
                       image_path=f'images/view_{i + 1:02d}_{view}.png',
                       pose_source=None, camera_to_world=None, intrinsics=None,
                       elevation_deg=None, azimuth_deg=None)
            doc['images'].append(row)
            out.writestr(row['image_path'], body)
        out.writestr('capture.json', json.dumps(doc))
    return stream.getvalue()


class Handoff(unittest.TestCase):
    def test_camera_and_sample(self):
        data = load_capture(SAMPLE.read_bytes())
        self.assertTrue(data['sample'])
        self.assertEqual(data['direction'], 'right')
        self.assertEqual(set(data['photos']), {'front', 'side'})

    def test_uncalibrated(self):
        data = load_capture(variant(['front', 'side', 'top', 'back']))
        self.assertIsNone(data['direction'])
        self.assertEqual(data['skipped'], ['top'])
        self.assertEqual(set(data['photos']), {'front', 'side', 'back'})
        data = load_capture(variant(['front', 'oblique']))
        self.assertEqual(data['skipped'], ['oblique'])
        self.assertEqual(set(data['photos']), {'front'})

    def test_missing_or_corrupt(self):
        for invalid in [b'not a zip', variant(['oblique']), variant(['front', 'front'])]:
            with self.assertRaises(ValueError):
                load_capture(invalid)

    def test_offline_assets(self):
        html = (DEMO / 'index.html').read_text('utf8')
        refs = re.findall(r'<script src="\./(assets/data-\d+\.js)"></script>', html)
        self.assertEqual(refs, [f'assets/data-{i:02d}.js' for i in range(1, 13)])
        config = json.loads(html.split('id="fieldConfig">', 1)[1].split('</script>', 1)[0])
        self.assertEqual(config['N'], 449174)
        self.assertEqual(config['refs'], [])
        checked = set()
        for line in (DEMO / 'sha256.txt').read_text('utf8').splitlines():
            digest, name = line.split('  ', 1)
            self.assertTrue((DEMO / name).resolve().is_relative_to(DEMO.resolve()))
            self.assertEqual(sha256((DEMO / name).read_bytes()).hexdigest(), digest, name)
            checked.add(name)
        self.assertTrue(set(refs + ['index.html', 'LightStage_Plastic.blend']) <= checked)

    def test_light_parameters(self):
        left, right, amber = [json.loads((DEMO / 'lighting' / (n + '.json')).read_bytes())['parameters']
                              for n in ('Left', 'Right', 'Amber')]
        self.assertFalse(left['field'])
        self.assertLess(left['key'], 0)
        self.assertGreater(right['key'], 0)
        self.assertNotEqual(right['gel'], amber['gel'])
        self.assertEqual({**left, 'key': right['key']}, right)
        self.assertEqual({**right, 'gel': amber['gel']}, amber)


if __name__ == '__main__':
    unittest.main(verbosity=2)
