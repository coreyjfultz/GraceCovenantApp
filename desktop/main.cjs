// Grace Covenant for Windows: the app's web build in its own window.
//
// The pages are served from app://grace/ (not file://) so the app's routes, storage and
// fetches work as they do on the web. Links to other sites open in the default browser.
const { app, BrowserWindow, protocol, net, session, shell, Menu, Tray, nativeImage, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, 'app');
const ORIGIN = 'app://grace';
let config = {};
try {
  config = JSON.parse(fs.readFileSync(path.join(__dirname, 'app-config.json'), 'utf8'));
} catch {}

// "Keep running in the background" (Pastor's Desk → Rhythm): closing the window leaves the app
// in the tray, and it starts, hidden, when the user signs in to Windows, so reminders arrive.
const settingsFile = () => path.join(app.getPath('userData'), 'desktop-settings.json');
let settings = { background: false };
function loadSettings() {
  try {
    settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {}
}
function saveSettings() {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(settings));
  } catch {}
}
let quitting = false;
let tray = null;
let mainWindow = null;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// One window: opening the app again brings it forward.
if (!app.requestSingleInstanceLock()) app.quit();

// Google/Microsoft sign-in finishes in the default browser, which opens
// gracecovenant://auth-callback#… (the address the church's server already allows for the phone
// apps). Windows starts the app again with that link; the running copy passes it to its window.
const SCHEME = 'gracecovenant';
function registerScheme() {
  if (!app.isPackaged) app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1] ?? '.')]);
  // The portable .exe runs from a temporary folder; register the .exe itself.
  else if (process.env.PORTABLE_EXECUTABLE_FILE) app.setAsDefaultProtocolClient(SCHEME, process.env.PORTABLE_EXECUTABLE_FILE, []);
  else app.setAsDefaultProtocolClient(SCHEME);
}
function passSignInLink(argv) {
  const link = argv.find((a) => a.startsWith(`${SCHEME}://`));
  if (link && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('desktop:sign-in-link', link);
}

function fileFor(urlPath) {
  const rel = decodeURIComponent(urlPath).replace(/^\/+/, '');
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) return null;
  if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  if (fs.existsSync(file + '.html')) return file + '.html';
  // Every other path is a screen of the app (e.g. /workshop/123/7).
  return path.extname(rel) ? null : path.join(ROOT, 'index.html');
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function applyBackground() {
  if (process.platform === 'win32' || process.platform === 'darwin') {
    // The portable .exe runs from a temporary folder; start the .exe itself.
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: settings.background, path: exe, args: ['--hidden'] });
  }
  if (settings.background && !tray) {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
    tray = new Tray(icon.isEmpty() ? icon : icon.resize({ width: 32, height: 32, quality: 'best' }));
    tray.setToolTip('Grace Covenant');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Grace Covenant', click: showWindow },
        { type: 'separator' },
        { label: 'Quit', click: () => { quitting = true; app.quit(); } },
      ]),
    );
    tray.on('click', showWindow);
  } else if (!settings.background && tray) {
    tray.destroy();
    tray = null;
  }
}

function createWindow({ hidden = false } = {}) {
  const win = new BrowserWindow({
    show: !hidden,
    width: 1360,
    height: 900,
    minWidth: 380,
    minHeight: 560,
    title: 'Grace Covenant',
    backgroundColor: '#F6F3EC',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      spellcheck: true,
      preload: path.join(__dirname, 'preload.cjs'),
      // Keep the reminder check running while the window is hidden in the tray.
      backgroundThrottling: false,
    },
  });
  win.on('close', (e) => {
    if (settings.background && !quitting) {
      e.preventDefault();
      win.hide();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    // The Workshop's "Print" opens a blank window and writes the page into it.
    if (url === 'about:blank' || url === '') return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    if (/^https?:|^mailto:|^tel:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(ORIGIN)) return;
    e.preventDefault();
    if (/^https?:|^mailto:|^tel:/.test(url)) shell.openExternal(url);
  });
  // Right-click: spelling suggestions, cut/copy/paste.
  win.webContents.on('context-menu', (_e, p) => {
    const items = [
      ...p.dictionarySuggestions.slice(0, 5).map((s) => ({ label: s, click: () => win.webContents.replaceMisspelling(s) })),
      ...(p.dictionarySuggestions.length ? [{ type: 'separator' }] : []),
      ...(p.isEditable ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] : p.selectionText ? [{ role: 'copy' }] : []),
    ];
    if (items.length) Menu.buildFromTemplate(items).popup();
  });

  win.loadURL(`${ORIGIN}/`);
  return win;
}

app.on('before-quit', () => {
  quitting = true;
});

// Only the app's own pages may use these.
const fromApp = (e) => (e.senderFrame?.url ?? '').startsWith(ORIGIN);
ipcMain.on('desktop:show', (e) => fromApp(e) && showWindow());
ipcMain.handle('desktop:get-background', (e) => (fromApp(e) ? settings.background : false));
ipcMain.handle('desktop:set-background', (e, on) => {
  if (!fromApp(e)) return settings.background;
  settings.background = !!on;
  saveSettings();
  applyBackground();
  return settings.background;
});

app.whenReady().then(() => {
  // Windows shows notifications under the app's name only with this set.
  app.setAppUserModelId('com.gracecovenant.app');
  loadSettings();
  protocol.handle('app', (req) => {
    const file = fileFor(new URL(req.url).pathname);
    if (!file) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // Library books, hymn recordings and the website's sermons come from the church website, which
  // doesn't send CORS headers an app:// page accepts (WordPress drops an app:// origin). Allow
  // them for those addresses only.
  const allowed = [config.contentBaseUrl, config.sermonsWebsiteUrl].filter(Boolean).map((u) => `${u.replace(/\/+$/, '')}/*`);
  if (allowed.length) {
    session.defaultSession.webRequest.onHeadersReceived({ urls: allowed }, (details, done) => {
      const headers = { ...details.responseHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'access-control-allow-origin') delete headers[k];
      headers['Access-Control-Allow-Origin'] = ['*'];
      done({ responseHeaders: headers });
    });
  }

  // Started with Windows: stay in the tray until opened.
  mainWindow = createWindow({ hidden: settings.background && process.argv.includes('--hidden') });
  applyBackground();
  registerScheme();
  app.on('second-instance', (_e, argv) => {
    showWindow();
    passSignInLink(argv);
  });
  app.on('activate', showWindow);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
