@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 18 or newer, then run Start.cmd again.
  pause
  exit /b 1
)
if /i "%~1"=="--no-open" (
  node.exe server.cjs --no-open
) else (
  node.exe server.cjs
)
if errorlevel 1 pause
