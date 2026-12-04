// Grace Covenant for Windows: the app's web build in its own window.
//
// The pages are served from app://grace/ (not file://) so the app's routes, storage and
// fetches work as they do on the web. Links to other sites open in the default browser.
const { app, BrowserWindow, protocol, net, session, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, 'app');
const ORIGIN = 'app://grace';
let config = {};
try {
  config = JSON.parse(fs.readFileSync(path.join(__dirname, 'app-config.json'), 'utf8'));
} catch {}

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// One window: opening the app again brings it forward.
if (!app.requestSingleInstanceLock()) app.quit();

function fileFor(urlPath) {
  const rel = decodeURIComponent(urlPath).replace(/^\/+/, '');
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) return null;
  if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  if (fs.existsSync(file + '.html')) return file + '.html';
  // Every other path is a screen of the app (e.g. /workshop/123/7).
  return path.extname(rel) ? null : path.join(ROOT, 'index.html');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 380,
    minHeight: 560,
    title: 'Grace Covenant',
    backgroundColor: '#F6F3EC',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: true },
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

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const file = fileFor(new URL(req.url).pathname);
    if (!file) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // Library books are downloaded from the church website, which may not send CORS headers
  // for an app:// page. Allow them for that address only.
  if (config.contentBaseUrl) {
    const base = config.contentBaseUrl.replace(/\/+$/, '');
    session.defaultSession.webRequest.onHeadersReceived({ urls: [`${base}/*`] }, (details, done) => {
      const headers = { ...details.responseHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'access-control-allow-origin') delete headers[k];
      headers['Access-Control-Allow-Origin'] = ['*'];
      done({ responseHeaders: headers });
    });
  }

  let win = createWindow();
  app.on('second-instance', () => {
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) win = createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
