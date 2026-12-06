@echo off
REM Backs up the LIVE database (LIVE_MONGO_URI in server\.env) to backups\LIVE_nba_tracker_<date>.gz. Read only.
call "%~dp0BACKUP-DATA.bat" live
