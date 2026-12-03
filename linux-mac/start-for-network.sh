#!/usr/bin/env bash
# NBA Tracker - one app on port 5000 for the college network
set -e
cd "$(dirname "$0")/.."
(cd client && npm run build)
echo "Open http://localhost:5000 here, or http://<this-computer-ip>:5000 from other computers"
cd server && npm start
