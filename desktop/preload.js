const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mandyDesktop', {
  getInit: () => ipcRenderer.invoke('mandy:init'),
  sendChat: (texto, falar) => ipcRenderer.invoke('mandy:chat', { texto, falar }),
  sendAudio: (base64, mime, falar) => ipcRenderer.invoke('mandy:audio', { base64, mime, falar }),
  clearChat: () => ipcRenderer.invoke('mandy:clear'),
  saveSettings: (payload) => ipcRenderer.invoke('mandy:saveSettings', payload),
  setEstado: (estado) => ipcRenderer.invoke('mandy:setEstado', estado),
  setOutfitMode: (mode) => ipcRenderer.invoke('mandy:setOutfitMode', mode),
  togglePin: () => ipcRenderer.invoke('mandy:togglePin'),
  checkUpdate: () => ipcRenderer.invoke('mandy:checkUpdate'),
  installUpdate: (payload) => ipcRenderer.invoke('mandy:installUpdate', payload),
  onUpdateProgress: (cb) => ipcRenderer.on('mandy:updateProgress', (_ev, data) => cb(data)),
  minimize: () => ipcRenderer.send('mandy:minimize'),
  closeToTray: () => ipcRenderer.send('mandy:hide'),
  onEstado: (cb) => ipcRenderer.on('mandy:estado', (_ev, data) => cb(data))
});
