const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('omiDesktop',{
  platform:'windows',appName:'Omi Desktop',
  connect:callback=>ipcRenderer.once('omi:connect',(_,key)=>callback(key)),
  files:()=>ipcRenderer.invoke('omi:desktop','files'),
  read:()=>ipcRenderer.invoke('omi:desktop','read'),
  save:data=>ipcRenderer.invoke('omi:desktop','save',data),
  mini:()=>ipcRenderer.invoke('omi:desktop','mini'),
  launch:text=>ipcRenderer.invoke('omi:desktop','launch',text),
});
