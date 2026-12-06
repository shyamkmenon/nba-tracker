@echo off
setlocal
title NBA Tracker - restore
cd /d "%~dp0..\server"
where mongorestore >nul 2>nul || (echo [!] mongorestore not found. Install "MongoDB Database Tools" from https://www.mongodb.com/try/download/database-tools and add its bin folder to PATH. & pause & exit /b 1)
set "FILE=%~1"
if not "%FILE%"=="" goto havefile
echo Drag a backup file [.gz] onto this .bat file, or type its full path.
set /p FILE=Backup file: 
:havefile
if not exist "%FILE%" (echo [!] File not found: %FILE% & pause & exit /b 1)
for /f "usebackq delims=" %%u in (`node scripts\dbUri.js --nodb`) do set "URI=%%u"
for /f "usebackq delims=" %%n in (`node scripts\dbUri.js --name`) do set "DBNAME=%%n"
echo.
echo WARNING: this REPLACES the data in this computer's database with the data in
echo   %FILE%
set /p OK=Type YES to continue: 
if not "%OK%"=="YES" (echo Cancelled. & pause & exit /b 0)
REM the backup may come from a database with another name (e.g. Atlas): put its collections into this one
mongorestore --uri="%URI%" --archive="%FILE%" --gzip --drop --nsFrom="$db$.$col$" --nsTo="%DBNAME%.$col$" || (echo [!] Restore failed. & pause & exit /b 1)
echo.
echo Data restored into the database "%DBNAME%".
echo Bringing it up to this code version ...
call npm run -s db:update
echo Start the app with 2-START.bat
pause
