// CHROME // SPRAWL — Standalone Cross-Platform Desktop Window (Linux, macOS, Windows)

const { app, BrowserWindow, ipcMain, Menu, protocol, shell, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_ROOT = path.resolve(__dirname, '..');
const SCHEME = 'app';
const HOST = 'chrome-sprawl';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
};

// Register custom app:// scheme as standard & secure before app.ready so ES Modules work with zero CORS or open ports
protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function getSavesDir() {
  const dir = path.join(app.getPath('userData'), 'saves');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getSaveFilePath() {
  return path.join(getSavesDir(), 'chrome_sprawl_save.json');
}

function getPrefsFilePath() {
  return path.join(app.getPath('userData'), 'prefs.json');
}

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function atomicWriteFileSync(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function loadWindowState() {
  const defaults = { width: 1440, height: 880, maximized: false };
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const saved = JSON.parse(raw);
    const width = Math.max(1024, Math.min(3840, Number(saved.width) || defaults.width));
    const height = Math.max(680, Math.min(2160, Number(saved.height) || defaults.height));
    const state = { width, height, maximized: !!saved.maximized };

    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      const displays = screen.getAllDisplays();
      const visible = displays.some((d) => {
        const b = d.workArea;
        return saved.x >= b.x - 100 && saved.x <= b.x + b.width - 100 && saved.y >= b.y - 40 && saved.y <= b.y + b.height - 80;
      });
      if (visible) {
        state.x = saved.x;
        state.y = saved.y;
      }
    }
    return state;
  } catch {
    return defaults;
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const maximized = win.isMaximized();
    const bounds = win.getNormalBounds();
    atomicWriteFileSync(
      getWindowStatePath(),
      JSON.stringify({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, maximized })
    );
  } catch {
    // non-fatal
  }
}

function registerAppProtocol() {
  protocol.handle(SCHEME, (request) => {
    const url = new URL(request.url);
    let relPath = decodeURIComponent(url.pathname || '/');
    if (relPath === '/' || relPath === '') relPath = '/index.html';

    const resolved = path.resolve(APP_ROOT, `.${relPath}`);
    if (!resolved.startsWith(APP_ROOT)) {
      return new Response('Forbidden', { status: 403 });
    }
    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      return new Response('Not Found', { status: 404 });
    }

    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const data = fs.readFileSync(resolved);
    return new Response(data, {
      status: 200,
      headers: { 'content-type': mime },
    });
  });
}

function buildAppMenu(win) {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'Game',
      submenu: [
        {
          label: 'Toggle Fullscreen',
          accelerator: isMac ? 'Ctrl+Command+F' : 'F11',
          click: () => {
            if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
          },
        },
        {
          label: 'Open Save Folder',
          click: () => shell.openPath(getSavesDir()),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

let mainWindow = null;

function createWindow() {
  const winState = loadWindowState();
  const iconPath = path.join(APP_ROOT, 'build', 'icon.png');
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    title: 'CHROME // SPRAWL',
    width: winState.width,
    height: winState.height,
    x: winState.x,
    y: winState.y,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#090d14',
    show: false,
    autoHideMenuBar: !isMac,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  buildAppMenu(mainWindow);

  // Prevent navigation away from app:// or opening external browser popups unexpectedly
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  let shown = false;
  const showMainWindow = () => {
    if (shown || !mainWindow || mainWindow.isDestroyed()) return;
    shown = true;
    if (winState.maximized) mainWindow.maximize();
    mainWindow.show();
  };

  // Fallback timer so a delayed ready-to-show can never leave an invisible hung lock process
  const showFallbackTimer = setTimeout(showMainWindow, 2500);

  mainWindow.once('ready-to-show', () => {
    clearTimeout(showFallbackTimer);
    showMainWindow();
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[CHROME // SPRAWL] Failed to load ${validatedURL}: (${errorCode}) ${errorDescription}`);
    showMainWindow();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[CHROME // SPRAWL] Renderer process gone:`, details);
    if (mainWindow && !mainWindow.isDestroyed() && details.reason !== 'clean-exit') {
      mainWindow.loadURL(`${SCHEME}://${HOST}/index.html`);
    }
  });

  mainWindow.on('unresponsive', () => {
    console.error('[CHROME // SPRAWL] Window became unresponsive — attempting recovery...');
    showMainWindow();
  });

  mainWindow.on('close', () => {
    clearTimeout(showFallbackTimer);
    saveWindowState(mainWindow);
  });
  mainWindow.on('closed', () => {
    clearTimeout(showFallbackTimer);
    mainWindow = null;
  });

  mainWindow.loadURL(`${SCHEME}://${HOST}/index.html`);
}

// === IPC HANDLERS FOR NATIVE SAVES, PREFS & WINDOW CONTROLS ===
function registerIPC() {
  ipcMain.on('desktop:getAppInfo', (event) => {
    const platMap = { linux: 'Linux', darwin: 'macOS', win32: 'Windows' };
    event.returnValue = {
      isDesktop: true,
      platform: platMap[process.platform] || process.platform,
      version: app.getVersion(),
      savePath: getSaveFilePath(),
    };
  });

  ipcMain.on('desktop:hasSave', (event) => {
    try {
      event.returnValue = fs.existsSync(getSaveFilePath());
    } catch {
      event.returnValue = false;
    }
  });

  ipcMain.on('desktop:loadGame', (event) => {
    try {
      const p = getSaveFilePath();
      event.returnValue = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    } catch {
      event.returnValue = null;
    }
  });

  ipcMain.on('desktop:saveGame', (event, jsonStr) => {
    try {
      if (typeof jsonStr !== 'string' || jsonStr.length > 10 * 1024 * 1024) {
        event.returnValue = false;
        return;
      }
      atomicWriteFileSync(getSaveFilePath(), jsonStr);
      event.returnValue = true;
    } catch {
      event.returnValue = false;
    }
  });

  ipcMain.on('desktop:saveGameAsync', (_event, jsonStr) => {
    try {
      if (typeof jsonStr !== 'string' || jsonStr.length > 10 * 1024 * 1024) return;
      const target = getSaveFilePath();
      const tmpPath = `${target}.tmp`;
      fs.promises.mkdir(path.dirname(target), { recursive: true })
        .then(() => fs.promises.writeFile(tmpPath, jsonStr, 'utf8'))
        .then(() => fs.promises.rename(tmpPath, target))
        .catch(() => {});
    } catch {
      // non-fatal
    }
  });

  ipcMain.on('desktop:loadPrefs', (event) => {
    try {
      const p = getPrefsFilePath();
      event.returnValue = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    } catch {
      event.returnValue = null;
    }
  });

  ipcMain.on('desktop:savePrefs', (event, jsonStr) => {
    try {
      if (typeof jsonStr !== 'string' || jsonStr.length > 256 * 1024) {
        event.returnValue = false;
        return;
      }
      atomicWriteFileSync(getPrefsFilePath(), jsonStr);
      event.returnValue = true;
    } catch {
      event.returnValue = false;
    }
  });

  ipcMain.on('desktop:savePrefsAsync', (_event, jsonStr) => {
    try {
      if (typeof jsonStr !== 'string' || jsonStr.length > 256 * 1024) return;
      const target = getPrefsFilePath();
      const tmpPath = `${target}.tmp`;
      fs.promises.mkdir(path.dirname(target), { recursive: true })
        .then(() => fs.promises.writeFile(tmpPath, jsonStr, 'utf8'))
        .then(() => fs.promises.rename(tmpPath, target))
        .catch(() => {});
    } catch {
      // non-fatal
    }
  });

  ipcMain.on('desktop:toggleFullscreen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  ipcMain.on('desktop:openSaveFolder', () => {
    shell.openPath(getSavesDir());
  });

  ipcMain.on('desktop:quitApp', () => {
    app.quit();
  });
}

// Single-instance lock so launching twice focuses the existing desktop game window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  });

  const cleanShutdown = () => {
    if (mainWindow && !mainWindow.isDestroyed()) saveWindowState(mainWindow);
    app.quit();
  };
  process.on('SIGINT', cleanShutdown);
  process.on('SIGTERM', cleanShutdown);

  app.whenReady().then(() => {
    app.setName('CHROME // SPRAWL');
    registerAppProtocol();
    registerIPC();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
