@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale Node.js 22.12 ou superior para executar o Anvil.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Execute npm ci nesta pasta antes de iniciar.
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 (
  pause
  exit /b 1
)
call npm run preview -- --port 5173 --strictPort --open
pause
