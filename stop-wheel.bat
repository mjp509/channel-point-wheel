@echo off
rem Stops the wheel started from this folder (leaves any other Node apps alone).
powershell -NoProfile -Command "$me = (Join-Path '%~dp0' 'index.js'); $p = Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($me) }; if ($p) { $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; 'Wheel stopped.' } else { 'The wheel was not running.' }"
