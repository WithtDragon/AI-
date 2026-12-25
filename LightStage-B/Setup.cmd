@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
set "PY=work\tgs\Scripts\python.exe"
if /i "%~1"=="--check" goto verify
echo LightStage 3D / local source setup
echo Read README.md and licenses first. Internet access is used only for installation.
echo Vendor packages and the two models will be installed under the project.
echo No photographs are sent. Use an empty, short Windows path for the source kit.
where uv.exe >nul 2>nul
if errorlevel 1 (
  echo Install uv for Windows first. See README.md.
  goto failed
)
set "UV_CACHE_DIR=%TEMP%\LS-3D-uv"
set "UV_LINK_MODE=copy"
if not exist "%PY%" (
  uv venv --python 3.11 work\tgs
  if errorlevel 1 goto failed
)
"%PY%" -B -c "import sys; assert sys.version_info[:2]==(3,11),'Requires CPython 3.11'"
if errorlevel 1 goto failed
uv pip install --python "%PY%" --no-deps --index-url https://download.pytorch.org/whl/cu128 torch==2.7.1+cu128 torchvision==0.22.1+cu128
if errorlevel 1 goto failed
uv pip install --python "%PY%" --default-index https://pypi.org/simple -r work\auto3d\requirements-lightstage.txt
if errorlevel 1 goto failed
uv pip check --python "%PY%"
if errorlevel 1 goto failed
"%PY%" -B -u -X utf8 work\auto3d\bootstrap.py --download
if errorlevel 1 goto failed
goto runtime
:verify
if not exist "%PY%" goto failed
"%PY%" -B -u -X utf8 work\auto3d\bootstrap.py
if errorlevel 1 goto failed
:runtime
"%PY%" -B -X utf8 work\auto3d\service.py --check
if errorlevel 1 goto failed
echo Ready. Open outputs\GS7\LightStage_Build.cmd
exit /b 0
:failed
echo Setup did not finish. Read the first error and README.md.
if /i not "%~1"=="--check" pause
exit /b 1
