'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('vantage', {
  platform: process.platform,
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (s) => ipcRenderer.invoke('settings:save', s)
  },
  camera: {
    start: () => ipcRenderer.invoke('camera:start'),
    stop: () => ipcRenderer.invoke('camera:stop'),
    test: (draft) => ipcRenderer.invoke('camera:test', draft),
    snapshot: (dataUrl) => ipcRenderer.invoke('camera:snapshot', dataUrl),
    onInit: on('camera:init'),
    onData: on('camera:data'),
    onStatus: on('camera:status'),
    onStats: on('camera:stats')
  },
  ptz: {
    move: (x, y) => ipcRenderer.invoke('ptz:move', { x, y }),
    stop: () => ipcRenderer.invoke('ptz:stop'),
    presets: () => ipcRenderer.invoke('ptz:presets'),
    goto: (token) => ipcRenderer.invoke('ptz:goto', token)
  },
  weather: {
    get: () => ipcRenderer.invoke('weather:get'),
    geocode: (q) => ipcRenderer.invoke('weather:geocode', q),
    locate: () => ipcRenderer.invoke('weather:locate')
  },
  news: {
    get: (force) => ipcRenderer.invoke('news:get', force)
  },
  music: {
    clear: () => ipcRenderer.invoke('music:clear')
  },
  spotify: {
    info: () => ipcRenderer.invoke('spotify:info'),
    connect: (clientId) => ipcRenderer.invoke('spotify:connect', clientId),
    disconnect: () => ipcRenderer.invoke('spotify:disconnect'),
    me: () => ipcRenderer.invoke('spotify:me'),
    state: () => ipcRenderer.invoke('spotify:state'),
    devices: () => ipcRenderer.invoke('spotify:devices'),
    playlists: () => ipcRenderer.invoke('spotify:playlists'),
    control: (action, arg) => ipcRenderer.invoke('spotify:control', action, arg),
    openPlayer: (prefer) => ipcRenderer.invoke('spotify:openPlayer', prefer)
  },
  app: {
    openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
    showItem: (file) => ipcRenderer.invoke('shell:showItem', file),
    toggleFullscreen: () => ipcRenderer.invoke('app:toggleFullscreen'),
    quit: () => ipcRenderer.invoke('app:quit'),
    onShortcut: on('shortcut')
  }
});
