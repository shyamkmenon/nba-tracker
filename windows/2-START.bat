@echo off
title NBA Tracker - running
cd /d "%~dp0.."
echo Starting NBA Tracker ...
echo Two windows open: "NBA API" (the server) and "NBA WEB" (the web pages). Keep both open while you work.
start "NBA API" cmd /k "cd /d server && npm run dev"
timeout /t 4 /nobreak >nul
start "NBA WEB" cmd /k "cd /d client && npm run dev"
timeout /t 5 /nobreak >nul
start "" http://localhost:5173
echo The app opens in your browser at http://localhost:5173
echo To stop: close the two windows.
timeout /t 8 >nul
