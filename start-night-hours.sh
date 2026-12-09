#!/bin/bash
set -e

cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/Library/Android/sdk/platform-tools:$PATH"

echo "=================================================="
echo "  Night Hours — Practical Launcher & VM Setup"
echo "=================================================="

# Ensure BlueStacks Air ADB is enabled in config
BS_CONF="/Users/Shared/Library/Application Support/BlueStacks/bluestacks.conf"
if [ -f "$BS_CONF" ]; then
  if grep -q 'bst.enable_adb_access="0"' "$BS_CONF"; then
    cp "$BS_CONF" "$BS_CONF.nh-bak" 2>/dev/null || true
    sed -i '' 's/bst.enable_adb_access="0"/bst.enable_adb_access="1"/' "$BS_CONF"
    echo "[✓] Enabled BlueStacks ADB access (127.0.0.1:5555)"
  else
    echo "[✓] BlueStacks ADB access already enabled"
  fi
fi

# Install npm packages if missing
if [ ! -d "node_modules" ]; then
  echo "[*] Installing frontend dependencies..."
  npm install
fi
if [ ! -d "backend/node_modules" ]; then
  echo "[*] Installing backend dependencies..."
  npm --prefix backend install
fi

echo "[✓] Starting Backend (:3001) + Vite Frontend (:5173)..."
echo "    Open http://localhost:5173/arena in your browser"
echo ""
exec npm run dev
