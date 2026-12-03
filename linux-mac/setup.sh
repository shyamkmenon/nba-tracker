#!/usr/bin/env bash
# NBA Tracker - first-time setup (Linux / macOS)
set -e
cd "$(dirname "$0")/.."
command -v node >/dev/null || { echo "Install Node.js 20 or newer from https://nodejs.org"; exit 1; }
node -e "process.exit(Number(process.versions.node.split('.')[0])>=20?0:1)" || { echo "Node.js 20 or newer is needed"; exit 1; }
echo "Node.js $(node -v)"
echo "--- 1/5 server packages";  (cd server && npm install)
echo "--- 2/5 settings file";    (cd server && npm run -s setup:env -- "${1:-}")
echo "--- 3/5 database check";   (cd server && npm run -s check:db) || { echo "Start MongoDB (sudo systemctl start mongod / brew services start mongodb-community) or set MONGO_URI in server/.env"; exit 1; }
echo "--- 4/5 NBA criteria and OBE starting data"; (cd server && npm run -s seed && npm run -s seed:obe)
echo "--- 5/5 web-page packages"; (cd client && npm install)
read -r -p "Create the first super admin now? (y/n) " a
if [[ "$a" =~ ^[Yy] ]]; then
  read -r -p "  Email: " e; read -r -p "  Full name: " n; read -r -s -p "  Password (8+ characters): " p; echo
  (cd server && npm run -s create-admin -- "$e" "$n" "$p")
fi
echo "Setup finished. Run ./linux-mac/start.sh"
