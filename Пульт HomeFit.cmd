@echo off
chcp 65001 >nul
title HomeFit Control Panel
cd /d "%~dp0"
set "NODE_DIR=C:\Users\User\tools\node-v26.15.0-win-x64"
if exist "%NODE_DIR%\node.exe" set "PATH=%NODE_DIR%;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Expected: %NODE_DIR%
  pause
  exit /b 1
)
node "tools\control-panel\server.mjs"
pause
