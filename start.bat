@echo off
cd /d "%~dp0"
node -v >nul 2>&1 || (echo Please install Node.js 18 or newer from https://nodejs.org & pause & exit /b)
node server.js
pause
