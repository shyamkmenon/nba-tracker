#!/usr/bin/env bash
# NBA Tracker - back up ALL data (incl. uploaded files) to backups/
set -e
cd "$(dirname "$0")/../server"
command -v mongodump >/dev/null || { echo "Install MongoDB Database Tools (mongodump)"; exit 1; }
mkdir -p ../backups
f="../backups/nba_tracker_$(date +%Y-%m-%d_%H%M).gz"
mongodump --uri="$(node scripts/dbUri.js)" --archive="$f" --gzip
echo "Backup saved: ${f#../}"
