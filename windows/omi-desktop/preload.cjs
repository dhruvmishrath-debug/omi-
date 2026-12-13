const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('omiDesktop', {
  platform: 'windows',
  appName: 'Omi Desktop',
});
