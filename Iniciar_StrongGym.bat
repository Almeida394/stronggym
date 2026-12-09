@echo off
cd /d "%~dp0"
echo StrongGym - abre http://127.0.0.1:8000 no navegador (ou a app stronggym.exe).
echo Os dados ficam em stronggym.sqlite3, nesta pasta. Para fechar: Ctrl+C.
where py >nul 2>nul
if %errorlevel% equ 0 (
  py -3 server.py %*
) else (
  python server.py %*
)
pause
