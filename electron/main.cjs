'use strict';
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');

app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService,WinRetrieveSuggestionsOnlyOnDemand');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
Menu.setApplicationMenu(null);

function isAllowedAppNavigation(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'file:') {
      const target = path.normalize(decodeURIComponent(parsed.pathname));
      const normalizedTarget = process.platform === 'win32' ? target.replace(/^\\/, '') : target;
      return normalizedTarget.toLowerCase().endsWith(path.join('dist', 'index.html').toLowerCase());
    }
    if (parsed.protocol === 'devtools:' || parsed.protocol === 'about:') return true;
    // Vite HMR / electron-vite style localhost during development
    if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Market Satış & Stok Takip',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  win.loadFile(path.join(__dirname, '../dist/index.html'));

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
    win.webContents.focus();
  });

  win.webContents.on('did-finish-load', () => {
    if (!win.isDestroyed()) {
      win.webContents.focus();
      setTimeout(() => {
        if (!win.isDestroyed()) {
          win.focus();
          win.webContents.focus();
        }
      }, 300);
    }
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedAppNavigation(url)) event.preventDefault();
  });
  win.webContents.on('will-redirect', (event, url) => {
    if (!isAllowedAppNavigation(url)) event.preventDefault();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    let parsed;
    try { parsed = new URL(url); } catch { return { action: 'deny' }; }
    if (parsed.protocol === 'https:' || parsed.protocol === 'mailto:') shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
