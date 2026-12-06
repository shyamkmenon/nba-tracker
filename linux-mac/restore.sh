#!/usr/bin/env bash
# NBA Tracker - restore a backup (REPLACES the current data):  ./linux-mac/restore.sh backups/nba_tracker_....gz
set -e
f="$1"; [ -f "$f" ] || { echo "Usage: restore.sh <backup file .gz>"; exit 1; }
f="$(cd "$(dirname "$f")" && pwd)/$(basename "$f")"
cd "$(dirname "$0")/../server"
command -v mongorestore >/dev/null || { echo "Install MongoDB Database Tools (mongorestore)"; exit 1; }
read -r -p "This REPLACES the data in this computer's database. Type YES: " ok
[ "$ok" = "YES" ] || { echo "Cancelled"; exit 0; }
db="$(node scripts/dbUri.js --name)"
mongorestore --uri="$(node scripts/dbUri.js --nodb)" --archive="$f" --gzip --drop --nsFrom='$db$.$col$' --nsTo="$db.\$col\$"
echo "Restored into $db."
npm run -s db:update
