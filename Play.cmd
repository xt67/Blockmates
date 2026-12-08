@echo off
setlocal
cd /d "%~dp0"
set "portable=%USERPROFILE%\Downloads\node-v22.23.5-win-x64\node-v22.23.5-win-x64"
if exist "%portable%\node.exe" set "PATH=%portable%;%PATH%"
where node >nul 2>nul || (echo Install Node 22 LTS, then run Play again. & pause & exit /b 1)
if not exist "node_modules\mineflayer\package.json" (
  call npm ci --no-audit --no-fund
  if errorlevel 1 (echo Dependency installation failed. & pause & exit /b 1)
)
set "MC_AI_SETUP_PORT=3012"
node scripts\check-ollama.cjs
if errorlevel 1 (pause & exit /b 1)
cd session
node ..\src\manager\index.js
pause
