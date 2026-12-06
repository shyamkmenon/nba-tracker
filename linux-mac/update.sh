#!/usr/bin/env bash
# NBA Tracker - update the code (git pull) and the database. Stop the running app first.
set -e
cd "$(dirname "$0")/.."
echo "Code version now: $(cat VERSION 2>/dev/null || echo ?)"
if command -v mongodump >/dev/null; then bash linux-mac/backup.sh; else echo "[!] mongodump not found - no backup made."; fi
if [ -d .git ]; then git pull --ff-only; else echo "Not a git folder: copy the new package over this folder (keep server/.env and backups), then press Enter."; read -r; fi
(cd server && npm install --no-audit --no-fund && npm run -s db:update)
(cd client && npm install --no-audit --no-fund && npm run build)
echo "Update finished. Code version: $(cat VERSION 2>/dev/null || echo ?). Start the app again."
