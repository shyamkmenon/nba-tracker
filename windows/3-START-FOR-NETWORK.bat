@echo off
title NBA Tracker - one app for the college network
cd /d "%~dp0.."
echo Building the web pages ...
cd client
call npm run build || (echo [!] Build failed. & pause & exit /b 1)
cd ..\server
echo.
echo The app is served from this computer on port 5000.
echo   On this computer:   http://localhost:5000
echo   Other computers:    http://THIS-COMPUTER-IP:5000   [find the IP with: ipconfig, then look for IPv4 Address]
echo   If others cannot open it, allow Node.js / port 5000 in Windows Firewall.
echo Keep this window open. Press Ctrl+C to stop.
echo.
call npm start
pause
