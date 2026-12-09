const { contextBridge, ipcRenderer } = require('electron');

const on = (channel, cb) => {
  const handler = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('drift', {
  init: () => ipcRenderer.invoke('app:init'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:set', patch),

  setInteractive: (active) => ipcRenderer.send('win:interactive', !!active),
  getCursor: () => ipcRenderer.invoke('win:cursor'),
  focusWindow: () => ipcRenderer.send('win:focus'),
  hide: () => ipcRenderer.send('win:hide'),
  quit: () => ipcRenderer.send('win:quit'),

  searchFiles: (q) => ipcRenderer.invoke('files:search', q),
  openFile: (p) => ipcRenderer.invoke('files:open', p),
  revealFile: (p) => ipcRenderer.invoke('files:reveal', p),
  openExplorer: () => ipcRenderer.invoke('files:explorer'),
  openDownloads: () => ipcRenderer.invoke('files:downloads'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),

  startStats: () => ipcRenderer.send('sys:start'),
  stopStats: () => ipcRenderer.send('sys:stop'),
  onStats: (cb) => on('sys:tick', cb),

  notify: (title, body) => ipcRenderer.send('app:notify', { title, body }),

  onSettings: (cb) => on('drift:settings', cb),
  onToggle: (cb) => on('drift:toggle-open', cb),
  onOpenView: (cb) => on('drift:open-view', cb),
  onBlur: (cb) => on('drift:blur', cb),
  onWake: (cb) => on('drift:wake', cb),
  onCapture: (cb) => on('drift:capture', cb)
});
