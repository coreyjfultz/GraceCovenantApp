// What the app's pages may ask of Windows: bring the window forward (when a notification is
// clicked), keep running in the tray for the Pastor's Desk notes, and hear back from a Google or
// Microsoft sign-in. Nothing else is exposed.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  show: () => ipcRenderer.send('desktop:show'),
  getBackground: () => ipcRenderer.invoke('desktop:get-background'),
  setBackground: (on) => ipcRenderer.invoke('desktop:set-background', !!on),
  // Google/Microsoft sign-in finishes in the browser, which hands the result back to the app as a
  // gracecovenant://auth-callback link.
  onSignInLink: (cb) => {
    const listener = (_e, link) => cb(String(link));
    ipcRenderer.on('desktop:sign-in-link', listener);
    return () => ipcRenderer.removeListener('desktop:sign-in-link', listener);
  },
});
