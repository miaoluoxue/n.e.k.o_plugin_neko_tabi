@echo off
setlocal
cd /d "%~dp0"
set "PORT=5191"

where python >nul 2>nul
if errorlevel 1 (
  echo Python 3 is required. Install it and add it to PATH.
  pause
  exit /b 1
)

start "Nekotabi Dev Server" /min cmd /c "python tools\dev_server.py --port %PORT%"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:%PORT%/?world=realms"

echo Nekotabi is running at http://127.0.0.1:%PORT%/?world=realms
echo Close the minimized "Nekotabi Dev Server" window to stop it.
pause
