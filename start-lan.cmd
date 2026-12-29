@echo off
cd /d "%~dp0"
node server/start.mjs --lan
pause
