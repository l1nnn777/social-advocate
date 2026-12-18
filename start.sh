#!/bin/bash
cd "$(dirname "$0")"
echo ""
echo " ============================================="
echo "  Social Advocate - Starting server..."
echo " ============================================="
echo ""
if ! command -v node &>/dev/null; then
    echo " ERROR: Node.js not found! Install from https://nodejs.org"
    exit 1
fi
echo " [1/3] Installing dependencies..."
npm install
echo " [2/3] Initializing database..."
node server/initDb.js
echo " [3/3] Starting server..."
echo ""
echo " Site:   http://localhost:3000"
echo " Admin:  http://localhost:3000/admin"
echo " Login:  admin / admin123"
echo ""
command -v open &>/dev/null && open http://localhost:3000
command -v xdg-open &>/dev/null && xdg-open http://localhost:3000 &
node server/index.js
