"""Assemble only the locally-authored scene builder and three measured appearance atlases."""
import json,shutil
from pathlib import Path
from rig_values import BASE_CONFIG
ROOT=Path(__file__).resolve().parent
OUT=ROOT.parents[1]/'outputs'/'GS7'
optical=['form.py','physical.py','bottle.json','rig_values.py','render_rig.py','studio/front.png','studio/back.png','studio/pump.png','studio/shell-fit.json']
def make():
    (OUT/'Cycles'/'studio').mkdir(exist_ok=True,parents=True)
    for name in optical:shutil.copyfile(ROOT/name,OUT/'Cycles'/name)
    presets=OUT/'presets';presets.mkdir(exist_ok=True,parents=True)
    for name,d in [('01_Window',{}),('02_Right',{'key':49}),('03_Side',{'az':76}),('04_Back',{'az':182}),('05_Refraction',{'room':2,'az':76,'ink':False}),
                   ('06_Empty',{'room':2,'az':76,'ink':False,'fluid':False}),
                   ('07_Silver',{'room':1,'az':342,'key':57,'size':185,'temp':6650,'power':86,'elev':18}),
                   ('08_Macro',{'zoom':2.25,'az':23,'elev':15,'x':-.055,'y':.634,'key':-34})]:
        preset={'format':'LightStage.Spray190/1','parameters':{**BASE_CONFIG,**d},'canvas':[1080,1584]}
        (presets/(name+'.json')).write_text(json.dumps(preset,indent=2),'utf8')
    cmd=r'''@echo off
setlocal DisableDelayedExpansion
set "BLENDER=%ProgramFiles%\Blender Foundation\Blender 5.3\blender.exe"
if not exist "%BLENDER%" set "BLENDER=blender.exe"
set "PRESET=%~dp0presets\01_Window.json"
if not "%~1"=="" set "PRESET=%~f1"
echo LightStage 3D / Physical photography
echo The .blend and PNG will be written to a new folder in renders.
"%BLENDER%" --background --factory-startup --disable-autoexec --python-exit-code 1 --python "%~dp0Cycles\render_rig.py" -- --preset "%PRESET%"
if errorlevel 1 (
  echo Failed. Check your JSON preset and your installation of Blender 5.3.
  pause
  exit /b 1
)
echo Done. See renders next to this file.
exit /b 0
'''
    (OUT/'Render_Cycles.cmd').write_bytes(cmd.replace('\n','\r\n').encode('ascii'))
    print('Optical kit ready',len(optical),len(list(presets.glob('*.json'))))
if __name__=='__main__':make()
