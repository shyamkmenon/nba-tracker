@echo off
setlocal
title NBA Tracker - backup
cd /d "%~dp0..\server"
where mongodump >nul 2>nul || (echo [!] mongodump not found. Install "MongoDB Database Tools" from https://www.mongodb.com/try/download/database-tools and add its bin folder to PATH. & pause & exit /b 1)
set "WHICH="
set "TAG=nba_tracker"
if /i "%~1"=="live" (set "WHICH=--live" & set "TAG=LIVE_nba_tracker")
if /i "%~1"=="live" (findstr /b /c:"LIVE_MONGO_URI=mongodb" .env >nul || (echo [!] LIVE_MONGO_URI is empty in server\.env. & pause & exit /b 1))
for /f "usebackq delims=" %%u in (`node scripts\dbUri.js %WHICH%`) do set "URI=%%u"
for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmm"') do set "STAMP=%%d"
if not exist "..\backups" mkdir "..\backups"
set "FILE=..\backups\%TAG%_%STAMP%.gz"
mongodump --uri="%URI%" --archive="%FILE%" --gzip || (echo [!] Backup failed. Is MongoDB running? & pause & exit /b 1)
echo.
echo Backup saved: backups\%TAG%_%STAMP%.gz
echo It holds ALL data: users, criteria, tasks, course files, marks and every uploaded file.
echo Copy it to a pen drive or Google Drive to move the data to another computer.
REM Scheduled daily backups: give the argument  auto  (Task Scheduler: Add arguments = auto) so it does not wait for a key.
if /i not "%~1"=="auto" if /i not "%~2"=="auto" pause
