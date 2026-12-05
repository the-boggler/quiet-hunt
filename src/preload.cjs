'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('quiet',{
  read:()=>ipcRenderer.invoke('quiet-read'),
  pick:profile=>ipcRenderer.invoke('quiet-pick',profile),
  choose:p=>ipcRenderer.invoke('quiet-choose',p),
  arm:action=>ipcRenderer.invoke('quiet-arm',action),
  gimps:()=>ipcRenderer.invoke('quiet-gimps'),
  onState:cb=>ipcRenderer.on('quiet-state',(_e,state)=>cb(state))
});
