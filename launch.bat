@echo off
cd /d "%~dp0"
if not exist "node_modules\electron" (
  echo Installing desktop runtime dependencies...
  call npm install
)
if not exist "node_modules\electron\path.txt" (
  echo Downloading Electron desktop binary...
  node node_modules\electron\install.js
)
echo Launching CHROME // SPRAWL Desktop Window...
call npm start
