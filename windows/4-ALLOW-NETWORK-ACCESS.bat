@echo off
title NBA Tracker - allow other computers to open the app
REM Run this ONCE on the server computer: right-click -> "Run as administrator".
net session >nul 2>&1 || (echo [!] Right-click this file and choose "Run as administrator". & pause & exit /b 1)
netsh advfirewall firewall delete rule name="NBA Tracker (port 5000)" >nul 2>&1
netsh advfirewall firewall add rule name="NBA Tracker (port 5000)" dir=in action=allow protocol=TCP localport=5000 profile=domain,private
echo.
echo [ok] Other computers on the college network can now open port 5000 of this computer.
echo      This computer's address (IPv4):
ipconfig | findstr /c:"IPv4"
echo.
echo      Open http://THAT-ADDRESS:5000 from the other computers.
pause
