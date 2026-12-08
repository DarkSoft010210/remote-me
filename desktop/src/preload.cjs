'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gatewaySettings', {
  get: () => ipcRenderer.invoke('gateway:get'),
  edit: () => ipcRenderer.invoke('gateway:edit'),
  cancel: () => ipcRenderer.invoke('gateway:cancel'),
  save: origin => ipcRenderer.invoke('gateway:save', origin),
  retry: () => ipcRenderer.invoke('gateway:retry'),
  onState: callback => {
    ipcRenderer.on('gateway:state', (_event, state) => callback(state));
  },
});
