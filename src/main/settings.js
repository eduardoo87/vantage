'use strict';
// Persistent settings stored as JSON in the per-user app data folder.
// The camera password is encrypted with the OS keychain (DPAPI on Windows,
// Keychain on macOS, libsecret/kwallet on Linux) via Electron safeStorage.

const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

const DEFAULTS = {
  camera: {
    name: 'Living Room',
    host: '',
    port: 554,
    username: '',
    stream: 'stream1',      // stream1 = 2K main, stream2 = low-res sub stream
    transcode: false,       // re-encode to H.264 (needed if the camera is set to H.265)
    audio: false,
    ptz: true,
    onvifPort: 2020,
    playback: 'smooth',     // 'smooth' (~1.5 s buffer, rides out Wi-Fi hiccups) | 'live' (lowest delay)
    demo: false
  },
  location: {
    mode: 'auto',           // 'auto' (IP based) or 'manual'
    label: '',
    lat: null,
    lon: null
  },
  units: {
    temperature: 'celsius', // 'celsius' | 'fahrenheit'
    wind: 'kmh',            // 'kmh' | 'mph' | 'ms'
    clock24: true
  },
  news: {
    sources: ['bbc-top', 'bbc-world', 'bbc-tech'],
    customFeeds: [],
    rotateSeconds: 12
  },
  music: {
    provider: 'ytmusic',    // 'ytmusic' | 'spotify' | 'none'
    spotifyClientId: '',
    radio: { country: '', favorites: [] }   // favourites: station objects from the directory
  },
  display: {
    fullscreen: true,
    keepAwake: true,
    hideCursor: true,
    ambientGlow: true,
    dynamicAccent: true,
    accent: '#7c8cff',
    tabletMode: 'off'      // 'off' | 'on' | 'auto' (on when a touchscreen is detected)
  }
};

let cache = null;

function filePath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function deepMerge(base, extra) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  if (!extra || typeof extra !== 'object') return out;
  for (const [k, v] of Object.entries(extra)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function load() {
  if (cache) return cache;
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(filePath(), 'utf8'));
  } catch { /* first run */ }
  cache = deepMerge(DEFAULTS, raw);
  return cache;
}

function persist() {
  fs.mkdirSync(path.dirname(filePath()), { recursive: true });
  fs.writeFileSync(filePath(), JSON.stringify(cache, null, 2), 'utf8');
}

// Secrets (camera password, Spotify tokens) are decrypted once at startup with the async
// safeStorage API and kept in memory in the main process only. Writes update memory at once,
// then encrypt and persist in order. Data written by the old sync API decrypts the same way.
let encAvailable = false;
const plain = { password: '', secrets: {} };
let writeChain = Promise.resolve();

function queue(fn) {
  const p = writeChain.then(fn);
  writeChain = p.catch(() => {});
  return p;
}

async function seal(raw) {
  if (encAvailable) {
    try { return { enc: (await safeStorage.encryptStringAsync(raw)).toString('base64') }; } catch { /* fall through */ }
  }
  // No keyring (e.g. minimal Linux session): plain text in the user-only app data folder;
  // the UI shows a warning.
  return { plain: raw };
}

async function init() {
  const s = load();
  try { encAvailable = await safeStorage.isAsyncEncryptionAvailable(); } catch { encAvailable = false; }
  let rewrite = false;
  const open = async (e) => {
    if (!e.enc) { if (encAvailable && e.plain) rewrite = true; return e.plain || ''; }
    const r = await safeStorage.decryptStringAsync(Buffer.from(e.enc, 'base64'));
    if (r.shouldReEncrypt) rewrite = true;
    return r.result;
  };
  try { plain.password = await open({ enc: s.camera.passwordEnc, plain: s.camera.passwordPlain }); } catch { plain.password = ''; }
  for (const [name, e] of Object.entries(s.secrets || {})) {
    try { const raw = await open(e || {}); plain.secrets[name] = raw ? JSON.parse(raw) : null; } catch { plain.secrets[name] = null; }
  }
  // Key rotated, or a keyring became available since a plain-text fallback: store again.
  if (rewrite) {
    if (plain.password) await setPassword(plain.password);
    for (const [name, v] of Object.entries(plain.secrets)) if (v) await setSecret(name, v);
  }
}

function getPassword() { return plain.password; }

function setPassword(pw) {
  plain.password = pw || '';
  return queue(async () => {
    const sealed = pw ? await seal(pw) : null;
    const c = load().camera;
    delete c.passwordEnc;
    delete c.passwordPlain;
    if (sealed && sealed.enc) c.passwordEnc = sealed.enc;
    else if (sealed) c.passwordPlain = sealed.plain;
    persist();
  });
}

// Generic secrets (e.g. Spotify refresh token). Never exposed to the UI.
function getSecret(name) { return plain.secrets[name] || null; }

function setSecret(name, value) {
  if (value == null) delete plain.secrets[name];
  else plain.secrets[name] = value;
  return queue(async () => {
    const s = load();
    s.secrets = s.secrets || {};
    if (value == null) delete s.secrets[name];
    else s.secrets[name] = await seal(JSON.stringify(value));
    persist();
  });
}

// What the renderer is allowed to see: never the password or tokens.
function publicView() {
  const s = JSON.parse(JSON.stringify(load()));
  s.music.spotifyConnected = Boolean(plain.secrets.spotify);
  delete s.secrets;
  s.camera.hasPassword = Boolean(plain.password);
  s.camera.passwordProtected = Boolean(s.camera.passwordEnc);
  delete s.camera.passwordEnc;
  delete s.camera.passwordPlain;
  s.meta = { encryptionAvailable: encAvailable, platform: process.platform };
  return s;
}

async function save(incoming) {
  const s = load();
  const next = JSON.parse(JSON.stringify(incoming || {}));
  delete next.meta;
  delete next.secrets;
  if (next.music) {
    delete next.music.spotifyConnected;
    if (typeof next.music.spotifyClientId === 'string') next.music.spotifyClientId = next.music.spotifyClientId.trim();
  }
  let pwChange;
  if (next.camera) {
    if (next.camera.clearPassword) pwChange = '';
    else if (typeof next.camera.password === 'string' && next.camera.password.length) pwChange = next.camera.password;
    delete next.camera.password;
    delete next.camera.clearPassword;
    delete next.camera.hasPassword;
    delete next.camera.passwordProtected;
    delete next.camera.passwordEnc;
    delete next.camera.passwordPlain;
    if (next.camera.port) next.camera.port = Number(next.camera.port) || 554;
    if (next.camera.onvifPort) next.camera.onvifPort = Number(next.camera.onvifPort) || 2020;
  }
  if (next.news && Array.isArray(next.news.customFeeds)) {
    next.news.customFeeds = next.news.customFeeds.map((u) => String(u).trim()).filter((u) => /^https?:\/\//i.test(u));
  }
  cache = deepMerge(s, next);
  // Arrays are replaced, not merged.
  if (next.news && Array.isArray(next.news.sources)) cache.news.sources = next.news.sources;
  if (next.news && Array.isArray(next.news.customFeeds)) cache.news.customFeeds = next.news.customFeeds;
  persist();
  if (pwChange !== undefined) await setPassword(pwChange);
  return publicView();
}

module.exports = { init, load, save, publicView, getPassword, getSecret, setSecret, DEFAULTS };
