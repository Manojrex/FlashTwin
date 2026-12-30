@echo off
cd /d "%~dp0"
if not exist .env goto setup
if not exist frontend\dist\index.html goto setup
if not exist .venv\Scripts\python.exe goto setup
.venv\Scripts\python.exe launcher.py
if errorlevel 1 pause
exit /b
:setup
echo Run Setup-FlashTwin.bat first.
pause
