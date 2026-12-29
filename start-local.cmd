@echo off
cd /d "%~dp0"
set "PORT=5190"
set "KART_PUBLIC_HOST="
set "KART_TLS_CERT="
set "KART_TLS_KEY="
node server/start.mjs
pause
