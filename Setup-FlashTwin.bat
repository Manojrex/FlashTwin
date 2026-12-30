@echo off
setlocal
cd /d "%~dp0"
python -c "import sys; assert sys.version_info >= (3,11)" || goto missing
node -e "let [a,b]=process.versions.node.split('.').map(Number);process.exit((a===20&&b>=19)||(a===22&&b>=12)||a>=24?0:1)" || goto missing
call npm --version || goto missing
choice /m "Install dependencies in .venv and frontend and build FlashTwin"
if errorlevel 2 exit /b 1
if not exist .venv\Scripts\python.exe python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt || goto failed
if not exist .env copy .env.example .env
pushd frontend
call npm ci || goto failed
call npm run build || goto failed
popd
.venv\Scripts\python.exe launcher.py check || goto failed
.venv\Scripts\python.exe test_engine.py || goto failed
echo Ready. Optional model settings go in .env. No keys needed.
pause
exit /b 0
:missing
echo Install Python 3.11+ and Node 22.12+ LTS with npm on PATH.
:failed
echo Setup incomplete. Review messages above.
pause
exit /b 1
