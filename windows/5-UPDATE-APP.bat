@echo off
setlocal
title NBA Tracker - update to the latest code
cd /d "%~dp0.."
echo ============================================================
echo   NBA Tracker - update the code and the database
echo   Close the running NBA Tracker windows first.
echo ============================================================
set "OLDV=?"
if exist VERSION set /p OLDV=<VERSION
echo Code version now: %OLDV%
echo.

echo --- 1/5  Backup of the data before the update ...
where mongodump >nul 2>nul && (call windows\BACKUP-DATA.bat auto) || (
  echo [!] mongodump not found, so no backup is made now.
  echo     Install "MongoDB Database Tools" to get automatic backups before updates.
  set /p GOON=Continue WITHOUT a backup? [Y/N]: 
)
if /i "%GOON%"=="N" (echo Cancelled. & pause & exit /b 0)

echo.
echo --- 2/5  Getting the new code ...
if exist .git (
  where git >nul 2>nul || (echo [!] Git is not installed. Install it from https://git-scm.com and run this again. & pause & exit /b 1)
  git pull --ff-only || (echo [!] git pull failed. Files were changed on this computer, or the internet is down. Ask for help before going on. & pause & exit /b 1)
) else (
  echo This folder is not linked to GitHub.
  echo Copy the new package over this folder first: unzip it and copy everything EXCEPT server\.env and backups.
  set /p COPIED=Have you copied the new files? [Y/N]: 
)
if /i "%COPIED%"=="N" (echo Cancelled. & pause & exit /b 0)
set "NEWV=?"
if exist VERSION set /p NEWV=<VERSION
echo Code version after the update: %NEWV%

echo.
echo --- 3/5  Installing packages (needs internet) ...
cd server
call npm install --no-audit --no-fund || (echo [!] npm install failed in server. & pause & exit /b 1)
cd ..\client
call npm install --no-audit --no-fund || (echo [!] npm install failed in client. & pause & exit /b 1)

echo.
echo --- 4/5  Updating the database (safe to repeat) ...
cd ..\server
call npm run -s db:update || (echo [!] The database update failed. The data is not changed. Is MongoDB running? & pause & exit /b 1)

echo.
echo --- 5/5  Building the web pages ...
cd ..\client
call npm run build || (echo [!] Build failed. & pause & exit /b 1)
cd ..

echo.
echo ============================================================
echo   Update finished: %OLDV% -^> %NEWV%
echo   Start the app again with windows\3-START-FOR-NETWORK.bat
echo   (or 2-START.bat on a work computer).
echo ============================================================
pause
