@echo off
title Mutate
cd /d "%~dp0"
rem The browser waits a moment, so the server is there first.
start "" /b cmd /c "ping -n 2 127.0.0.1 >nul & start http://localhost:4747"
node serve.js
pause
