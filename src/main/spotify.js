'use strict';
// Spotify via the official Web API.
//
// Sign-in happens in the user's default browser (where they are usually already logged in).
// Spotify then redirects the browser to a tiny one-shot server on 127.0.0.1, which hands the
// authorization code back to the app (OAuth Authorization Code + PKCE, no client secret).
// Audio plays in the Spotify desktop app or the web player in the user's browser; Vantage
// shows what's playing and controls it (Spotify Connect).

const http = require('http');
const crypto = require('crypto');
const { shell, app } = require('electron');

const API = 'https://api.spotify.com/v1';
const ACCOUNTS = 'https://accounts.spotify.com';
const PREFERRED_PORT = 43821;
const REDIRECT_PATH = '/callback';
const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-read-recently-played'
].join(' ');

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

class SpotifyError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

class Spotify {
  constructor({ getClientId, getTokens, setTokens }) {
    this.getClientId = getClientId;
    this.getTokens = getTokens;
    this.setTokens = setTokens;
    this.pending = null;     // in-flight sign-in
    this.profile = null;
  }

  static redirectUri(port = PREFERRED_PORT) {
    return `http://127.0.0.1:${port}${REDIRECT_PATH}`;
  }

  // ---------- sign-in ----------
  connect() {
    if (this.pending) {
      shell.openExternal(this.pending.url);
      return this.pending.promise;
    }
    const clientId = this.getClientId();
    if (!clientId) return Promise.reject(new SpotifyError('NO_CLIENT_ID', 'Add your Spotify Client ID first.'));

    const verifier = b64url(crypto.randomBytes(64));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));

    let server;
    const promise = new Promise((resolve, reject) => {
      server = http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname !== REDIRECT_PATH) { res.writeHead(404).end(); return; }
        const err = u.searchParams.get('error');
        const code = u.searchParams.get('code');
        if (u.searchParams.get('state') !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(false, 'This sign-in link has expired. Start again from Vantage.'));
          return;
        }
        if (err || !code) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(false, err === 'access_denied' ? 'You cancelled the sign-in.' : `Spotify returned: ${err || 'no code'}`));
          finish(new SpotifyError('DENIED', err === 'access_denied' ? 'Sign-in was cancelled' : `Spotify sign-in failed (${err})`));
          return;
        }
        try {
          const tok = await this._token({
            grant_type: 'authorization_code',
            code,
            redirect_uri: this.pending.redirect,
            client_id: clientId,
            code_verifier: verifier
          });
          this._store(tok);
          this.profile = null;
          const me = await this.me().catch(() => null);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(true, me ? `Signed in as ${me.name}.` : 'Signed in.'));
          finish(null, { connected: true, profile: me });
        } catch (e) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(false, e.message));
          finish(e);
        }
      });

      const timer = setTimeout(() => finish(new SpotifyError('TIMEOUT', 'Sign-in timed out. Try again.')), 5 * 60 * 1000);
      const finish = (e, v) => {
        clearTimeout(timer);
        setTimeout(() => server.close(), 500);
        this.pending = null;
        if (e) reject(e); else resolve(v);
        app.focus({ steal: true });
      };

      const start = (port) => server.listen(port, '127.0.0.1');
      server.once('error', (e) => {
        // Preferred port busy: Spotify accepts any loopback port for PKCE as long as the path matches.
        if (e.code === 'EADDRINUSE') { server.removeAllListeners('error'); server.once('error', (e2) => finish(e2)); start(0); }
        else finish(e);
      });
      server.once('listening', () => {
        const redirect = Spotify.redirectUri(server.address().port);
        const url = `${ACCOUNTS}/authorize?${new URLSearchParams({
          client_id: clientId,
          response_type: 'code',
          redirect_uri: redirect,
          code_challenge_method: 'S256',
          code_challenge: challenge,
          scope: SCOPES,
          state
        })}`;
        this.pending.redirect = redirect;
        this.pending.url = url;
        shell.openExternal(url);
      });
      start(PREFERRED_PORT);
    });
    promise.catch(() => {}); // callers handle the error; never let it become an unhandled rejection
    this.pending = { promise, redirect: null, url: null };
    return promise;
  }

  cancel() {
    this.pending = null;
  }

  disconnect() {
    this.setTokens(null);
    this.profile = null;
  }

  async _token(params) {
    const res = await fetch(`${ACCOUNTS}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(10000)
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (j.error === 'invalid_grant') throw new SpotifyError('AUTH', 'Spotify sign-in expired. Connect again.');
      if (j.error === 'invalid_client') throw new SpotifyError('CLIENT', 'Spotify rejected the Client ID. Check it in Settings → Music.');
      throw new SpotifyError('AUTH', j.error_description || j.error || `Token request failed (${res.status})`);
    }
    return j;
  }

  _store(tok) {
    const prev = this.getTokens() || {};
    this.setTokens({
      access: tok.access_token,
      refresh: tok.refresh_token || prev.refresh,
      expires: Date.now() + (tok.expires_in - 60) * 1000
    });
  }

  async _access(force = false) {
    const t = this.getTokens();
    if (!t || !t.refresh) throw new SpotifyError('NOT_CONNECTED', 'Spotify is not connected');
    if (!force && t.access && Date.now() < t.expires) return t.access;
    try {
      this._store(await this._token({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: this.getClientId() }));
    } catch (e) {
      if (e.code === 'AUTH' || e.code === 'CLIENT') this.setTokens(null);
      throw e;
    }
    return this.getTokens().access;
  }

  async api(method, path, { query, body } = {}, retried = false) {
    const token = await this._access();
    const url = `${API}${path}${query ? `?${new URLSearchParams(query)}` : ''}`;
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000)
    });
    if (res.status === 401 && !retried) {
      await this._access(true);
      return this.api(method, path, { query, body }, true);
    }
    if (res.status === 204 || res.status === 202) return null;
    const text = await res.text();
    let j = null;
    try { j = text ? JSON.parse(text) : null; } catch { /* some endpoints return plain text */ }
    if (!res.ok) {
      const msg = (j && j.error && (j.error.message || j.error)) || `Spotify error ${res.status}`;
      const reason = j && j.error && j.error.reason;
      if (res.status === 404 && (reason === 'NO_ACTIVE_DEVICE' || /device/i.test(msg))) throw new SpotifyError('NO_DEVICE', 'No active Spotify player');
      if (res.status === 403 && (reason === 'PREMIUM_REQUIRED' || /premium/i.test(msg))) throw new SpotifyError('PREMIUM', 'Spotify Premium is required to control playback');
      if (res.status === 403) throw new SpotifyError('FORBIDDEN', `${msg}. If this is a new Spotify app, add your account under User Management in the Spotify dashboard.`);
      if (res.status === 429) throw new SpotifyError('RATE', 'Spotify asked us to slow down');
      throw new SpotifyError('API', msg);
    }
    return j;
  }

  // ---------- data ----------
  async me() {
    if (this.profile) return this.profile;
    const j = await this.api('GET', '/me');
    this.profile = { name: j.display_name || j.id, id: j.id, image: pickImage(j.images, 64) };
    return this.profile;
  }

  async state() {
    const j = await this.api('GET', '/me/player', { query: { additional_types: 'track,episode' } });
    if (!j) return { idle: true };
    const it = j.item || {};
    const isEp = it.type === 'episode';
    return {
      idle: false,
      playing: Boolean(j.is_playing),
      title: it.name || '',
      artist: isEp ? (it.show && it.show.name) || '' : (it.artists || []).map((a) => a.name).join(', '),
      album: isEp ? '' : (it.album && it.album.name) || '',
      art: pickImage(isEp ? it.images : it.album && it.album.images, 300),
      uri: it.uri || '',
      progress: j.progress_ms || 0,
      duration: it.duration_ms || 0,
      shuffle: Boolean(j.shuffle_state),
      repeat: j.repeat_state || 'off',
      context: j.context ? j.context.uri : '',
      device: j.device ? { id: j.device.id, name: j.device.name, type: j.device.type, volume: j.device.volume_percent, supportsVolume: j.device.supports_volume !== false } : null,
      at: Date.now()
    };
  }

  async devices() {
    const j = await this.api('GET', '/me/player/devices');
    return (j && j.devices ? j.devices : []).map((d) => ({ id: d.id, name: d.name, type: d.type, active: d.is_active, volume: d.volume_percent }));
  }

  async playlists() {
    const j = await this.api('GET', '/me/playlists', { query: { limit: 50 } });
    return (j && j.items ? j.items : []).filter(Boolean).map((p) => ({
      id: p.id,
      uri: p.uri,
      name: p.name,
      owner: p.owner && (p.owner.display_name || p.owner.id),
      image: pickImage(p.images, 300),
      count: (p.items && p.items.total) ?? (p.tracks && p.tracks.total) ?? null
    }));
  }

  async control(action, arg) {
    switch (action) {
      case 'play': return this.api('PUT', '/me/player/play', { query: arg && arg.device ? { device_id: arg.device } : undefined, body: arg && arg.context ? { context_uri: arg.context } : undefined });
      case 'pause': return this.api('PUT', '/me/player/pause');
      case 'next': return this.api('POST', '/me/player/next');
      case 'prev': return this.api('POST', '/me/player/previous');
      case 'volume': return this.api('PUT', '/me/player/volume', { query: { volume_percent: Math.max(0, Math.min(100, Math.round(arg))) } });
      case 'seek': return this.api('PUT', '/me/player/seek', { query: { position_ms: Math.max(0, Math.round(arg)) } });
      case 'shuffle': return this.api('PUT', '/me/player/shuffle', { query: { state: String(Boolean(arg)) } });
      case 'repeat': return this.api('PUT', '/me/player/repeat', { query: { state: ['off', 'context', 'track'].includes(arg) ? arg : 'off' } });
      case 'transfer': return this.api('PUT', '/me/player', { body: { device_ids: [arg.device], play: Boolean(arg.play) } });
      default: throw new SpotifyError('API', `Unknown action ${action}`);
    }
  }

  // Start a player: the desktop app if installed, otherwise the web player in the default browser.
  openPlayer(prefer) {
    const hasApp = Boolean(app.getApplicationNameForProtocol('spotify://'));
    if (prefer !== 'web' && hasApp) { shell.openExternal('spotify:'); return 'app'; }
    shell.openExternal('https://open.spotify.com/');
    return 'web';
  }
}

function pickImage(images, want) {
  if (!Array.isArray(images) || !images.length) return '';
  const sorted = [...images].sort((a, b) => (a.width || 0) - (b.width || 0));
  const hit = sorted.find((i) => (i.width || 0) >= want) || sorted[sorted.length - 1];
  return hit.url || '';
}

function page(ok, message) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Vantage · Spotify</title>
<style>body{margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(ellipse at 30% 20%,#1d2a52,#05060b 70%);color:#eef1ff;font:16px system-ui,-apple-system,'Segoe UI',sans-serif}
.card{padding:42px 48px;border-radius:24px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);text-align:center;max-width:420px}
.dot{width:64px;height:64px;border-radius:50%;margin:0 auto 18px;display:grid;place-items:center;background:${ok ? '#1ed760' : '#ff3b5c'};color:#05060b;font-size:34px;font-weight:700}
h1{font-size:22px;margin:0 0 8px;font-weight:600}p{margin:0;color:rgba(226,232,255,.7);line-height:1.5}</style></head>
<body><div class="card"><div class="dot">${ok ? '✓' : '!'}</div><h1>${ok ? 'Spotify connected' : 'Spotify not connected'}</h1><p>${esc(message)}<br>${ok ? 'You can close this tab and go back to Vantage.' : ''}</p></div></body></html>`;
}

module.exports = { Spotify, SpotifyError, PREFERRED_PORT };
