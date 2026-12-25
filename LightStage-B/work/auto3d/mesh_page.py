"""Write a standalone viewer of the exact two GLBs exported for this job."""
from local_env import *
import base64
def build(folder,raw,painted,report):
    folder=Path(folder)
    def embed(name):return base64.b64encode((folder/name).read_bytes()).decode('ascii')
    params=dict(summary=json.loads((folder/'geometry.json').read_bytes()),report=report,
                counts=[len(raw.faces),len(painted.faces)])
    page=(BASE/'mesh.html').read_text(encoding='utf8')
    page=page.replace('__INFO__',json.dumps(params,ensure_ascii=False).replace('<','\\u003c'))
    page=page.replace('__RAW__',embed('Hunyuan_raw.glb')).replace('__PAINT__',embed('Photo_color.glb'))
    (folder/'Preview.html').write_text(page,encoding='utf8')
