@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
  py -3 reading_manager.py
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  python reading_manager.py
  goto :eof
)

echo Python 3 was not found on this computer.
echo.
echo Please install Python 3 from https://www.python.org/downloads/
echo and make sure the launcher "py" or command "python" is available.
echo.
echo After installing, run this file again.
pause
