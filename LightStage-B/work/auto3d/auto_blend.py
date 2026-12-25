"""Build an optional editable template and hide the raw AI mesh as a reference."""
from local_env import *
import shutil,subprocess
def blender_path():
    default=Path(os.environ.get('ProgramFiles','C:/Program Files'))/'Blender Foundation'/'Blender 5.3'/'blender.exe'
    if default.is_file():return default
    if os.environ.get('LIGHTSTAGE_BLENDER'):
        p=Path(os.environ['LIGHTSTAGE_BLENDER'])
        if p.is_file() and p.is_absolute():return p
    found=shutil.which('blender')
    return Path(found) if found else None
def build(job):
    job=Path(job).resolve()
    report=json.loads((job/'finish.json').read_bytes())
    engine=blender_path()
    if report.get('optical') and engine:
        try:
            script=BASE.parent/'gs7'/'render_rig.py'
            cmd=[str(engine),'--background','--factory-startup','--disable-autoexec','--python-exit-code','1','--python',str(script),
                 '--','--asset-folder',str(job/'materials'),'--dest',str(job),'--only-model']
            target=job/'LightStage_Auto.blend'
            if not target.exists():
                with (job/'blender.txt').open('wb') as log:
                    p=subprocess.run(cmd,stdout=log,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL,timeout=290,cwd=BASE.parents[1],creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                if p.returncode or not target.exists() or target.stat().st_size<15000:raise ValueError('Blender 导出失败。详见 blender.txt。')
            report['blend']=True
            report['blend_reference']='hidden network mesh, 13-part parametric spray assembly inferred from photos'
            script_cmd=r'''@echo off
setlocal DisableDelayedExpansion
set "ENGINE=%ProgramFiles%\Blender Foundation\Blender 5.3\blender.exe"
if not exist "%ENGINE%" set "ENGINE=blender.exe"
if defined LIGHTSTAGE_BLENDER set "ENGINE=%LIGHTSTAGE_BLENDER%"
set "PRESET=%~dp0LightStage-rig.json"
if not "%~1"=="" set "PRESET=%~f1"
"%ENGINE%" --background --factory-startup --disable-autoexec --python-exit-code 1 --python "%~dp0..\..\Cycles\render_rig.py" -- --asset-folder "%~dp0materials" --preset "%PRESET%"
if errorlevel 1 (
  echo Check your Blender installation and the Optical.html JSON file.
  pause
  exit /b 1
)
echo Done. See renders next to this file.
exit /b 0
'''
            (job/'Render_Auto.cmd').write_bytes(script_cmd.replace('\n','\r\n').encode('ascii'))
        except Exception as e:
            import traceback;traceback.print_exc()
            report['blend']=False;report['blend_error']=str(e)[:160]
    else:
        report['blend']=False
        if report.get('optical'):report['blend_error']='未安装可用的 Blender。GLB 和光学预览仍可用。'
    write_json(job/'finish.json',report);print('BLEND',report.get('blend'),report.get('blend_error',''))
    return report
if __name__=='__main__':
    build(Path(sys.argv[1]))
