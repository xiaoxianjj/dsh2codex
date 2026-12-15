@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
if /I "%~nx1"=="DeepSeek Harness.exe" set "DSH_APP=%~dp1"
for %%D in ("%LOCALAPPDATA%\Programs\DeepSeek Harness" "%LOCALAPPDATA%\Programs\deepseek-harness" "%ProgramFiles%\DeepSeek Harness" "%LOCALAPPDATA%\DeepSeek Harness") do if not defined DSH_APP if exist "%%~D\DeepSeek Harness.exe" set "DSH_APP=%%~D"
set "NODE=%DSH_APP%\resources\runtime\primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE%" goto missing
set "NODE_OPTIONS="
set "NODE_PATH="
set "ELECTRON_RUN_AS_NODE="
"%NODE%" "%~dp0setup.mjs"
set "RESULT=%ERRORLEVEL%"
goto finish
:missing
echo 请先安装并启动一次 DSH 桌面版。自定义目录请将 DeepSeek Harness.exe 拖到此脚本上。
set "RESULT=1"
:finish
pause
exit /b %RESULT%
