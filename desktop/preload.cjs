// What the app's pages may ask of Windows: bring the window forward (when a notification is
// clicked), and keep running in the tray for the Pastor's Desk notes. Nothing else is exposed.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  show: () => ipcRenderer.send('desktop:show'),
  getBackground: () => ipcRenderer.invoke('desktop:get-background'),
  setBackground: (on) => ipcRenderer.invoke('desktop:set-background', !!on),
});
