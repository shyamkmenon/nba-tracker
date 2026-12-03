#!/usr/bin/env bash
# NBA Tracker - run for development (two processes); Ctrl+C stops both.
cd "$(dirname "$0")/.."
(cd server && npm run dev) & API=$!
sleep 3
(cd client && npm run dev) & WEB=$!
trap 'kill $API $WEB 2>/dev/null' INT TERM EXIT
echo "Open http://localhost:5173"
wait
