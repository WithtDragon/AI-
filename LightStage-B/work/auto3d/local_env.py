"""Workspace-only dependencies. Inference is always offline."""
from pathlib import Path
import os, sys, json
BASE=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path[:0]=[str(BASE/'deps'),str(BASE.parent/'tgs-deps'),str(BASE/'vendor')]
for k,v in [('HF_HOME',str(BASE/'cache'/'hf')),('TORCH_HOME',str(BASE/'cache'/'torch')),('HF_HUB_OFFLINE','1'),('HF_HUB_DISABLE_TELEMETRY','1'),('TRANSFORMERS_OFFLINE','1'),('OMP_NUM_THREADS','4'),('MKL_NUM_THREADS','4'),('OPENBLAS_NUM_THREADS','2'),('PYTORCH_CUDA_ALLOC_CONF','max_split_size_mb:256')]:
    os.environ[k]=v
def write_json(path,value):
    path=Path(path)
    part=path.with_name(path.name+'.tmp');part.write_text(json.dumps(value,indent=2,ensure_ascii=False),'utf8');part.replace(path)
DIRECTIONS=('front','left','back','right')
