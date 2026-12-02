#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d "node_modules/electron" ]; then
  echo "Installing desktop runtime dependencies..."
  npm install
fi

if [ ! -f "node_modules/electron/path.txt" ]; then
  echo "Downloading Electron desktop binary..."
  node node_modules/electron/install.js
fi

echo "Launching CHROME // SPRAWL Desktop Window..."
exec npm start
