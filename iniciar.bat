@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo No se encuentra Node.js.
  echo Instala la version LTS desde https://nodejs.org y vuelve a abrir este archivo.
  start https://nodejs.org
  pause
  exit /b
)
echo Iniciando Conexiones en http://localhost:3000
echo Deja esta ventana abierta mientras dure la partida. Ctrl+C para parar.
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
node server.js
pause
