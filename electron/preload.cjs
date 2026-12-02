// Secure Electron Preload Bridge — Exposes native save storage & window controls to the renderer

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('chromeSprawlDesktop', {
  getAppInfo: () => ipcRenderer.sendSync('desktop:getAppInfo'),
  hasSave: () => ipcRenderer.sendSync('desktop:hasSave'),
  loadGame: () => ipcRenderer.sendSync('desktop:loadGame'),
  saveGame: (jsonStr) => ipcRenderer.sendSync('desktop:saveGame', jsonStr),
  saveGameAsync: (jsonStr) => ipcRenderer.send('desktop:saveGameAsync', jsonStr),
  loadPrefs: () => ipcRenderer.sendSync('desktop:loadPrefs'),
  savePrefs: (jsonStr) => ipcRenderer.send('desktop:savePrefsAsync', jsonStr),
  toggleFullscreen: () => ipcRenderer.send('desktop:toggleFullscreen'),
  openSaveFolder: () => ipcRenderer.send('desktop:openSaveFolder'),
  quitApp: () => ipcRenderer.send('desktop:quitApp'),
});
