'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, shell, Menu, powerSaveBlocker, session, screen } = require('electron');

// Optional isolated profile (used for testing): VANTAGE_USERDATA=/some/dir
if (process.env.VANTAGE_USERDATA) app.setPath('userData', process.env.VANTAGE_USERDATA);

const settings = require('./settings');
const { CameraStream, probe } = require('./camera');
const { OnvifPtz } = require('./onvif');
const weather = require('./weather');
const news = require('./news');
const { Spotify, PREFERRED_PORT } = require('./spotify');
const radio = require('./radio');
const { Updater } = require('./updater');

const DEMO_FLAG = process.argv.includes('--demo');

// Let the camera keep playing with sound after a reconnect, without needing a click first.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const MUSIC_PARTITION = 'persist:music';

// Google and YouTube refuse sign-in from user agents that advertise Electron.
app.userAgentFallback = app.userAgentFallback
  .replace(/\sElectron\/\S+/i, '')
  .replace(/\svantage\/\S+/i, '');

let win = null;
let blockerId = null;
const ptz = new OnvifPtz();
const spotify = new Spotify({
  getClientId: () => settings.load().music.spotifyClientId,
  getTokens: () => settings.getSecret('spotify'),
  setTokens: (t) => settings.setSecret('spotify', t)
});

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

const relay = new radio.RadioRelay(send);
const updater = new Updater(send);

const camera = new CameraStream({
  send,
  getConfig: () => {
    const s = settings.load();
    return {
      cam: { ...s.camera, demo: s.camera.demo || DEMO_FLAG },
      password: settings.getPassword(),
      ffmpeg: s.camera.ffmpegPath
    };
  }
});

function ptzConfig() {
  const s = settings.load();
  return { host: s.camera.host, port: s.camera.onvifPort || 2020, user: s.camera.username, pass: settings.getPassword() };
}

function applyKeepAwake() {
  const want = settings.load().display.keepAwake;
  if (want && blockerId == null) blockerId = powerSaveBlocker.start('prevent-display-sleep');
  if (!want && blockerId != null) {
    powerSaveBlocker.stop(blockerId);
    blockerId = null;
  }
}

function buildMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  // macOS keeps a minimal menu so Cmd+Q, Cmd+C/V and fullscreen behave natively.
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { label: 'Settings…', accelerator: 'Cmd+,', click: () => send('shortcut', 'settings') },
        { role: 'togglefullscreen' },
        { role: 'reload' },
        { role: 'toggleDevTools' }
      ]
    }
  ]));
}

function createWindow() {
  const s = settings.load();
  const shot = process.env.VANTAGE_SHOT;
  const size = (process.env.VANTAGE_SIZE || '').match(/^(\d+)x(\d+)$/);
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  win = new BrowserWindow({
    width: size ? Number(size[1]) : Math.min(1600, width),
    height: size ? Number(size[2]) : Math.min(900, height),
    useContentSize: true,
    minWidth: 480,
    minHeight: 480,
    backgroundColor: '#05060b',
    fullscreen: !shot && !size && s.display.fullscreen,
    show: false,
    title: 'Vantage',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      backgroundThrottling: false
    }
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    // Screenshot test runs render off-screen so they don't pop up over the desktop.
    if (shot && process.env.VANTAGE_SHOT_HIDDEN) { win.setPosition(-10000, -10000); win.showInactive(); }
    else win.show();
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const mod = input.control || input.meta;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); event.preventDefault(); }
    else if (mod && input.key === ',') { send('shortcut', 'settings'); event.preventDefault(); }
    else if (input.key === 'F5') { send('shortcut', 'refresh'); event.preventDefault(); }
    else if (mod && input.shift && input.key.toLowerCase() === 'i') { win.webContents.toggleDevTools(); }
  });

  // Never navigate the dashboard itself; open external links in the system browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); openExternal(url); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });

  win.on('closed', () => {
    camera.stop();
    win = null;
  });

  if (shot) {
    const delay = Number(process.env.VANTAGE_SHOT_DELAY || 9000);
    const log = [];
    win.webContents.on('console-message', (e) => log.push(`[${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`));
    win.webContents.once('did-finish-load', () => {
      if (process.env.VANTAGE_SHOT_JS) {
        setTimeout(() => win.webContents.executeJavaScript(process.env.VANTAGE_SHOT_JS).catch((e) => log.push(`shot-js: ${e.message}`)), Number(process.env.VANTAGE_SHOT_JS_AT) || delay / 2);
      }
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(shot, img.toPNG());
        const diag = await win.webContents.executeJavaScript(`JSON.stringify({
          drawer: document.getElementById('drawer').className,
          ytm: localStorage.getItem('ytmUsed'),
          side: document.querySelector('.side').getBoundingClientRect(),
          dash: document.getElementById('dash').getBoundingClientRect()
        })`).catch((e) => e.message);
        fs.writeFileSync(`${shot}.log`, `${diag}\n${log.join('\n')}`);
        app.quit();
      }, delay);
    });
  }
}

function openExternal(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
}

// Lock down the embedded music webview.
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    if (params.partition !== MUSIC_PARTITION || !/^https:\/\/(music\.youtube\.com|accounts\.google\.com)/.test(params.src || '')) {
      event.preventDefault();
    }
  });
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\/([a-z0-9-]+\.)*(google\.com|youtube\.com|gstatic\.com)\//i.test(url)) contents.loadURL(url);
      else openExternal(url);
      return { action: 'deny' };
    });
  }
});

// ---------- IPC ----------
ipcMain.handle('settings:get', () => {
  const v = settings.publicView();
  v.meta.demoFlag = DEMO_FLAG;
  v.meta.newsCatalog = news.catalog();
  return v;
});

ipcMain.handle('settings:save', async (_e, next) => {
  const before = JSON.stringify(settings.load().camera) + settings.getPassword();
  const out = await settings.save(next);
  const after = JSON.stringify(settings.load().camera) + settings.getPassword();
  applyKeepAwake();
  if (before !== after) camera.start();
  out.meta.demoFlag = DEMO_FLAG;
  out.meta.newsCatalog = news.catalog();
  return out;
});

ipcMain.handle('camera:start', () => { camera.start(); return true; });
ipcMain.handle('camera:stop', () => { camera.stop(); return true; });
ipcMain.handle('camera:test', (_e, draft) => {
  const s = settings.load();
  const cam = { ...s.camera, ...(draft || {}) };
  const pw = draft && draft.password ? draft.password : settings.getPassword();
  return probe(cam, pw, s.camera.ffmpegPath);
});

ipcMain.handle('camera:snapshot', (_e, dataUrl) => {
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new Error('Invalid image');
  const dir = path.join(app.getPath('pictures'), 'Vantage');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
  const file = path.join(dir, `Vantage_${stamp}.${m[1] === 'jpeg' ? 'jpg' : 'png'}`);
  fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
  return file;
});
ipcMain.handle('shell:showItem', (_e, file) => { shell.showItemInFolder(file); });

const wrap = (fn) => async (...a) => {
  try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { ok: false, error: e.message }; }
};
ipcMain.handle('ptz:move', wrap((_e, { x, y }) => ptz.move(ptzConfig(), Number(x) || 0, Number(y) || 0)));
ipcMain.handle('ptz:stop', wrap(() => ptz.stop(ptzConfig())));
ipcMain.handle('ptz:presets', wrap(async () => ({ presets: await ptz.presets(ptzConfig()) })));
ipcMain.handle('ptz:goto', wrap((_e, token) => ptz.gotoPreset(ptzConfig(), token)));

ipcMain.handle('weather:get', wrap(() => weather.forecast(settings.load())));
ipcMain.handle('weather:geocode', wrap(async (_e, q) => ({ results: await weather.geocode(q) })));
ipcMain.handle('weather:locate', wrap(() => weather.locateByIp()));
ipcMain.handle('news:get', wrap((_e, force) => news.fetchAll(settings.load().news, force)));

// Spotify: errors carry a code the UI can act on (NO_DEVICE, PREMIUM, NOT_CONNECTED, ...)
const sp = (fn) => async (...a) => {
  try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, code: e.code || 'ERROR', error: e.message }; }
};
if (process.env.VANTAGE_SPOTIFY_MOCK) {
  // Test-only: sample data so the connected layout can be checked without an account.

  const mock = {
    'spotify:me': { name: 'Demo User' },
    'spotify:state': { idle: false, playing: true, title: 'Midnight Drive', artist: 'The Night Shift', album: 'City Lights', art: '', uri: 'spotify:track:x', progress: 74000, duration: 213000, shuffle: true, repeat: 'context', context: 'spotify:playlist:2', device: { id: 'd1', name: 'Vantage laptop', type: 'Computer', volume: 64, supportsVolume: true }, at: 0 },
    'spotify:devices': [{ id: 'd1', name: 'Vantage laptop', type: 'Computer', active: true, volume: 64 }, { id: 'd2', name: 'Kitchen speaker', type: 'Speaker', active: false }, { id: 'd3', name: 'Phone', type: 'Smartphone', active: false }],
    'spotify:playlists': ['Morning Coffee', 'Focus Flow', 'Friday Night', 'Road Trip', 'Chill Evenings', 'Workout Mix'].map((n, i) => ({ id: String(i), uri: `spotify:playlist:${i}`, name: n, owner: 'Demo User', image: '', count: 20 + i * 7 }))
  };
  for (const [ch, data] of Object.entries(mock)) {
    ipcMain.handle(ch, () => ({ ok: true, data: ch === 'spotify:state' ? { ...data, at: Date.now() } : data }));
  }
  ipcMain.handle('spotify:control', () => ({ ok: true, data: null }));

}
const handleUnlessMocked = (ch, fn) => { if (!process.env.VANTAGE_SPOTIFY_MOCK) ipcMain.handle(ch, fn); };
ipcMain.handle('spotify:info', () => ({ redirectUri: Spotify.redirectUri(PREFERRED_PORT), connected: Boolean(settings.getSecret('spotify')) }));
ipcMain.handle('spotify:connect', sp(async (_e, clientId) => {
  if (typeof clientId === 'string' && clientId.trim()) await settings.save({ music: { spotifyClientId: clientId.trim() } });
  return spotify.connect();
}));
ipcMain.handle('spotify:disconnect', sp(async () => { spotify.disconnect(); return true; }));
handleUnlessMocked('spotify:me', sp(() => spotify.me()));
handleUnlessMocked('spotify:state', sp(() => spotify.state()));
handleUnlessMocked('spotify:devices', sp(() => spotify.devices()));
handleUnlessMocked('spotify:playlists', sp(() => spotify.playlists()));
handleUnlessMocked('spotify:control', sp((_e, action, arg) => spotify.control(action, arg)));
// Radio
ipcMain.handle('radio:countries', wrap(async () => ({ countries: await radio.countries() })));
ipcMain.handle('radio:stations', wrap(async (_e, q) => ({ stations: await radio.stations(q || {}) })));
ipcMain.handle('radio:play', wrap(async (_e, station) => ({ src: await relay.register(station || {}) })));
ipcMain.handle('radio:stop', () => { relay.stop(); return true; });

// Updates
ipcMain.handle('update:check', wrap(() => updater.check()));
ipcMain.handle('update:install', () => updater.install());
ipcMain.handle('app:version', () => app.getVersion());

ipcMain.handle('spotify:openPlayer', sp((_e, prefer) => spotify.openPlayer(prefer)));

ipcMain.handle('app:openExternal', (_e, url) => openExternal(url));
ipcMain.handle('app:toggleFullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('music:clear', async () => {
  await session.fromPartition(MUSIC_PARTITION).clearStorageData();
  return true;
});

// ---------- lifecycle ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(async () => {
    await settings.init();
    buildMenu();
    applyKeepAwake();
    createWindow();
    app.on('activate', () => { if (!win) createWindow(); });
  });
}

app.on('window-all-closed', () => {
  camera.stop();
  app.quit();
});
app.on('before-quit', () => camera.stop());
