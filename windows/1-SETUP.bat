@echo off
setlocal
title NBA Tracker - first-time setup
cd /d "%~dp0.."
echo ============================================================
echo   NBA Tracker - first-time setup on this computer
echo ============================================================
echo.

where node >nul 2>nul || (echo [!] Node.js is not installed. Install Node.js 20 or newer from https://nodejs.org and run this again. & pause & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0])>=20?0:1)" || (echo [!] Node.js is too old. Install version 20 or newer from https://nodejs.org & pause & exit /b 1)
for /f %%v in ('node -v') do echo [ok] Node.js %%v

echo.
echo --- 1/5  Installing the server packages (needs internet, takes a few minutes)...
cd server
call npm install || (echo [!] npm install failed in server. Check the internet connection. & pause & exit /b 1)

echo.
echo --- 2/5  Creating the settings file server\.env ...
call npm run -s setup:env

echo.
echo --- 3/5  Checking the database ...
call npm run -s check:db || (echo. & echo [!] Start MongoDB, or put your MongoDB Atlas address in server\.env as MONGO_URI, then run this again. & pause & exit /b 1)

echo.
echo --- 4/5  Loading the NBA criteria and the OBE starting data (safe to repeat) ...
call npm run -s seed
call npm run -s seed:obe

echo.
echo --- 5/5  Installing the web-page packages ...
cd ..\client
call npm install || (echo [!] npm install failed in client. & pause & exit /b 1)
cd ..

echo.
set /p MAKEADMIN=Create the first super admin account now? [Y/N]: 
if /i not "%MAKEADMIN%"=="Y" goto done
set /p AEMAIL=  Email: 
set /p ANAME=  Full name: 
set /p APASS=  Password, 8 or more characters: 
cd server
call npm run -s create-admin -- "%AEMAIL%" "%ANAME%" "%APASS%"
cd ..
:done

echo.
echo ============================================================
echo   Setup finished.
echo   Next: double-click windows\2-START.bat to run the app.
echo ============================================================
pause
