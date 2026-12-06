@echo off
rem Starts the wheel in a minimized window. Double-click it, or let OBS run it (obs-wheel-autostart.lua).
rem First run installs what it needs and opens the setup page in your browser.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get the LTS version from https://nodejs.org, then run this again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing for the first time, this takes a minute...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 ( echo Install failed. & pause & exit /b 1 )
)

rem Already running from this folder? Then just open the dashboard.
powershell -NoProfile -Command "$me = (Join-Path '%~dp0' 'index.js'); if (Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($me) }) { exit 1 }"
if errorlevel 1 (
  echo The wheel is already running.
  exit /b 0
)

rem Output goes to wheel.log in this folder.
start "Channel Point Wheel" /D "%~dp0" /min cmd /c node "%~dp0index.js" ^>^> wheel.log 2^>^&1
echo Wheel started. Setup page: http://localhost:3000/dashboard   Log: %~dp0wheel.log
