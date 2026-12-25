@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
if not exist "work\tgs\Scripts\python.exe" (
    echo Please run Setup.cmd first. The offline sample is in demo\index.html.
    pause
    exit /b 1
)
call "outputs\GS7\LightStage_Build.cmd" %*
exit /b %ERRORLEVEL%
