const { app, BrowserWindow, shell, protocol } = require('electron');
const path = require('path');
const serveModule = require('electron-serve');
const serve = typeof serveModule === 'function' ? serveModule : serveModule.default;

const loadURL = serve({ 
  directory: 'dist',
  scheme: 'http',
  hostname: 'journal.local'
});

// Enable Floating Note (Document Picture-in-Picture) support
app.commandLine.appendSwitch('enable-features', 'DocumentPictureInPictureAPI');
app.commandLine.appendSwitch('enable-experimental-web-platform-features');
app.commandLine.appendSwitch('disable-web-security');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('no-referrer-when-downgrade');
app.commandLine.appendSwitch('ignore-certificate-errors');
app.commandLine.appendSwitch('allow-running-insecure-content');

const isDev = !app.isPackaged;

// Set the App ID for Windows taskbar icon consistency
if (process.platform === 'win32') {
  app.setAppUserModelId('com.souljournal.desktop');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    autoHideMenuBar: true,
    title: 'SoulJournal',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#ffffff',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      nativeWindowOpen: true, // Needed for PiP
      experimentalFeatures: true,
      webSecurity: false
    }
  });

  // Identify as Chrome to bypass media restrictions
  win.webContents.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

  // Handle Floating Note (Picture-in-Picture) windows
  win.webContents.setWindowOpenHandler(({ url, frameName, features }) => {
    const isFloating = frameName === 'Floating Note' || features.includes('documentPictureInPicture');
    
    if (isFloating) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 340,
          height: 500,
          resizable: true,
          minimizable: false,
          maximizable: false,
          alwaysOnTop: true,
          title: 'Floating Note',
          autoHideMenuBar: true,
          frame: true,
          backgroundColor: '#ffffff',
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
          }
        }
      };
    }
    
    // Open external links in default browser
    if (url && url.startsWith('http') && !url.includes('journal.local') && !url.includes('puter.com')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }

    // Allow Puter.js auth popups to stay inside the app
    if (url.includes('puter.com')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 800,
          height: 600,
          autoHideMenuBar: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
          }
        }
      };
    }
    
    return { action: 'allow' };
  });

  if (isDev) {
    win.loadURL('http://localhost:5173');
    win.webContents.openDevTools();
  } else {
    loadURL(win).catch(err => {
      console.error('FAILED TO LOAD VIA SERVER:', err);
      // Fallback
      const indexPath = path.join(__dirname, 'dist', 'index.html');
      win.loadFile(indexPath).catch(err2 => {
         win.loadFile(path.join(__dirname, 'index.html')).catch(err3 => {
            console.error('CRITICAL ERROR', err3);
         });
      });
    });
  }

  win.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('RENDER ERROR:', errorCode, errorDescription);
  });
}

// Auto-close Puter.js auth windows once they reach the desktop/success state
app.on('browser-window-created', (event, win) => {
  win.webContents.on('did-navigate', (event, url) => {
    if (url.includes('puter.com') && (url.includes('puter.com/success') || url.endsWith('puter.com/') || url.includes('puter.com/desktop'))) {
      console.log('[Electron] Puter auth complete, closing popup...');
      setTimeout(() => {
        if (!win.isDestroyed()) win.close();
      }, 1000);
    }
  });
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
