@echo off
setlocal
cd /d "%~dp0..\.."
if not exist "work\tgs\Scripts\python.exe" goto missing
if not exist "work\auto3d\service.py" goto missing
"work\tgs\Scripts\python.exe" -u -B -X utf8 "work\auto3d\service.py" --open %*
if errorlevel 1 pause
exit /b
:missing
echo LightStage needs the original work folder and the bundled Python environment.
echo Keep outputs and work together, or run the setup from the source kit.
pause
exit /b 1
