@echo off
title NBA Tracker - copy the live data to this computer's working database
cd /d "%~dp0..\server"
echo This copies ALL live data (read only) into the working database in server\.env (MONGO_URI)
echo and brings it up to this code version. The working database is replaced.
echo.
call npm run -s db:copy-live
pause
