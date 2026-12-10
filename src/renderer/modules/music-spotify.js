import { $, $$, bus, esc } from './util.js';
import { icon } from './icons.js';

// Spotify through the official Web API (Spotify Connect remote).
// Audio comes from the Spotify desktop app or the web player in the default browser;
// this panel shows what's playing and controls it.

const sp = window.vantage.spotify;
const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const devIcon = (t) => ({ Computer: icon.laptop, Smartphone: icon.phone, Tablet: icon.phone, Speaker: icon.speaker }[t] || icon.speaker);

export function createSpotify(ui, initialSettings) {
  let settings = initialSettings;
  let state = null;            // last /me/player result
  let status = 'init';         // init | disconnected | connecting | ready | nodevice | error
  let message = '';
  let pollTimer = null;
  let tickTimer = null;
  let devTimer = null;
  let drawerOpen = false;
  let playlists = null;
  let playlistsAt = 0;
  let devices = [];
  let pendingContext = null;   // playlist to start once a player appears
  let pendingUntil = 0;
  let volTimer = null;
  let profile = null;
  let interacting = false;     // pointer held down inside the panel (e.g. dragging volume)
  let lastSig = '';

  const connected = () => settings.music.spotifyConnected;

  // ---------- polling ----------
  async function poll() {
    clearTimeout(pollTimer);
    if (status === 'connecting') { pollTimer = setTimeout(poll, 3000); return; }
    const r = await sp.state();
    if (r.ok) {
      settings.music.spotifyConnected = true;
      state = r.data;
      status = state.idle ? 'nodevice' : 'ready';
      message = '';
      if (pendingContext && Date.now() < pendingUntil) await tryPendingPlay();
    } else {
      handleError(r);
    }
    paintAll();
    pollTimer = setTimeout(poll, status === 'ready' && state && state.playing ? 3000 : 6000);
  }

  function handleError(r) {
    if (r.code === 'NOT_CONNECTED' || r.code === 'AUTH' || r.code === 'CLIENT') {
      status = 'disconnected';
      message = r.code === 'NOT_CONNECTED' ? '' : r.error;
      settings.music.spotifyConnected = false;
    } else if (r.code === 'NO_DEVICE') {
      status = 'nodevice';
    } else if (r.code !== 'RATE') {
      status = 'error';
      message = r.error;
    }
  }

  function soon() { clearTimeout(pollTimer); pollTimer = setTimeout(poll, 700); }

  // Smooth progress between polls.
  function tick() {
    if (state && !state.idle && state.playing) {
      const pos = Math.min(state.duration, state.progress + (Date.now() - state.at));
      ui.render(info(pos));
      paintProgress(pos);
      if (pos >= state.duration && state.duration) soon();
    }
  }

  function info(pos) {
    if (!state || state.idle || !state.title) return null;
    return { title: state.title, artist: state.artist, album: state.album, art: state.art, playing: state.playing, t: pos ?? state.progress, d: state.duration };
  }

  async function act(action, arg, optimistic) {
    if (optimistic && state) optimistic(state);
    paintAll();
    const r = await sp.control(action, arg);
    if (!r.ok) {
      handleError(r);
      if (r.code === 'NO_DEVICE') { ui.openDrawer(true); }
      if (r.code === 'PREMIUM') { status = 'error'; message = 'Spotify Premium is needed to control playback from other apps.'; }
      paintAll();
    }
    soon();
    return r;
  }

  async function tryPendingPlay() {
    const d = await sp.devices();
    if (!d.ok || !d.data.length) return;
    const target = d.data.find((x) => x.active) || d.data[0];
    const ctx = pendingContext;
    pendingContext = null;
    await act('play', { context: ctx, device: target.id });
  }

  async function playContext(uri) {
    const r = await sp.control('play', { context: uri });
    if (r.ok) { soon(); return; }
    if (r.code === 'NO_DEVICE') {
      // No player running: use an idle device if Spotify knows one, otherwise start a player.
      const d = await sp.devices();
      if (d.ok && d.data.length) { await act('play', { context: uri, device: d.data[0].id }); return; }
      pendingContext = uri;
      pendingUntil = Date.now() + 45000;
      const where = await sp.openPlayer();
      message = where.ok && where.data === 'web'
        ? 'Opening the Spotify web player in your browser… playback starts as soon as it is ready.'
        : 'Opening the Spotify app… playback starts as soon as it is ready.';
      paintPanel();
      waitForDevice();
      return;
    }
    handleError(r);
    paintAll();
  }

  function waitForDevice() {
    clearInterval(devTimer);
    devTimer = setInterval(async () => {
      if (!pendingContext || Date.now() > pendingUntil) {
        clearInterval(devTimer);
        if (pendingContext) { pendingContext = null; message = 'No Spotify player appeared. Open Spotify, then pick the playlist again.'; paintPanel(); }
        return;
      }
      await tryPendingPlay();
      if (!pendingContext) { clearInterval(devTimer); message = ''; }
    }, 2500);
  }

  // ---------- painting ----------
  function paintAll() {
    if (status === 'disconnected') ui.setIdleText('Spotify not connected', 'Open the library to connect');
    else if (status === 'nodevice') ui.setIdleText('Nothing playing', 'Open the library to start Spotify');
    else if (status === 'error') ui.setIdleText('Spotify', message || 'Something went wrong');
    else ui.render(info());
    if (drawerOpen && !interacting) {
      // Only rebuild the panel when something visible changed; progress is updated separately.
      const st = state || {};
      const sig = JSON.stringify([status, message, st.title, st.playing, st.shuffle, st.repeat, st.context, st.art,
        st.device && st.device.id, st.device && st.device.volume, devices.map((d) => d.id + d.active), playlists && playlists.length, profile && profile.name]);
      if (sig !== lastSig) paintPanel();
    }
  }

  function paintProgress(pos) {
    const box = $('.sp-seek');
    if (!box || !state || state.idle) return;
    $('.sp-seek .cur').textContent = fmt(pos);
    $('.sp-seek .dur').textContent = fmt(state.duration);
    $('.sp-track i').style.width = `${state.duration ? (pos / state.duration) * 100 : 0}%`;
  }

  function paintPanel() {
    const body = ui.drawerBody();
    lastSig = '';
    if (status === 'disconnected' || status === 'init') { body.innerHTML = connectView(); wireConnect(); return; }

    const st = state && !state.idle ? state : null;
    const playing = Boolean(st && st.playing);
    body.innerHTML = `
      <div class="sp">
        <div class="sp-hero">
          <div class="sp-bg" style="${st && st.art ? `background-image:url('${esc(st.art)}')` : ''}"></div>
          <div class="sp-art" style="${st && st.art ? `background-image:url('${esc(st.art)}')` : ''}">${st && st.art ? '' : icon.music}</div>
          <div class="sp-meta">
            <div class="sp-title">${esc(st ? st.title : 'Nothing playing')}</div>
            <div class="sp-artist">${esc(st ? [st.artist, st.album].filter(Boolean).join(' · ') : 'Pick a playlist below')}</div>
          </div>
          <div class="sp-seek"><span class="cur">0:00</span><div class="sp-track"><i></i></div><span class="dur">0:00</span></div>
          <div class="sp-ctrl">
            <button class="sp-ib ${st && st.shuffle ? 'on' : ''}" data-a="shuffle" title="Shuffle">${icon.shuffle}</button>
            <button class="sp-ib" data-a="prev" title="Previous">${icon.prev}</button>
            <button class="sp-play" data-a="toggle" title="Play / pause">${playing ? icon.pause : icon.play}</button>
            <button class="sp-ib" data-a="next" title="Next">${icon.next}</button>
            <button class="sp-ib ${st && st.repeat !== 'off' ? 'on' : ''}" data-a="repeat" title="Repeat: ${st ? st.repeat : 'off'}">${icon.repeat}${st && st.repeat === 'track' ? '<b>1</b>' : ''}</button>
          </div>
          <label class="sp-vol" ${st && st.device && st.device.supportsVolume ? '' : 'hidden'}>${icon.volume}<input type="range" min="0" max="100" value="${st && st.device ? st.device.volume : 50}"></label>
        </div>
        ${message ? `<div class="sp-note ${status === 'error' ? 'bad' : ''}">${esc(message)}</div>` : ''}
        <div class="sp-sec">
          <div class="sp-h">Playing on</div>
          <div class="sp-devs">${devicesView(st)}</div>
        </div>
        <div class="sp-sec">
          <div class="sp-h">Your playlists ${profile ? `<span>· ${esc(profile.name)}</span>` : ''}</div>
          <div class="sp-grid">${playlistsView()}</div>
        </div>
      </div>`;
    paintProgress(st ? Math.min(st.duration, st.progress + (st.playing ? Date.now() - st.at : 0)) : 0);
    wirePanel();
    const s2 = state || {};
    lastSig = JSON.stringify([status, message, s2.title, s2.playing, s2.shuffle, s2.repeat, s2.context, s2.art,
      s2.device && s2.device.id, s2.device && s2.device.volume, devices.map((d) => d.id + d.active), playlists && playlists.length, profile && profile.name]);
  }

  function devicesView(st) {
    const list = devices.length ? devices : (st && st.device ? [{ ...st.device, active: true }] : []);
    const chips = list.map((d) => `<button class="sp-dev ${d.active ? 'on' : ''}" data-dev="${esc(d.id)}">${devIcon(d.type)}<span>${esc(d.name)}</span></button>`).join('');
    return `${chips}
      <button class="sp-dev ghost" data-open="app">${icon.external}<span>Open Spotify app</span></button>
      <button class="sp-dev ghost" data-open="web">${icon.external}<span>Web player in browser</span></button>`;
  }

  function playlistsView() {
    if (!playlists) return '<div class="sp-empty">Loading playlists…</div>';
    if (!playlists.length) return '<div class="sp-empty">No playlists in your library yet.</div>';
    const ctx = state && state.context;
    return playlists.map((p) => `
      <button class="sp-card ${ctx === p.uri ? 'on' : ''}" data-uri="${esc(p.uri)}" title="${esc(p.name)}">
        <div class="sp-cover" style="${p.image ? `background-image:url('${esc(p.image)}')` : ''}">${p.image ? '' : icon.music}<i>${icon.play}</i></div>
        <div class="sp-cn">${esc(p.name)}</div>
        <div class="sp-cs">${esc(p.count != null ? `${p.count} tracks` : p.owner || '')}</div>
      </button>`).join('');
  }

  function connectView() {
    const hasId = Boolean(settings.music.spotifyClientId);
    return `
      <div class="sp-connect">
        <div class="sp-logo">${icon.spotify}</div>
        <h2>Connect Spotify</h2>
        <p>Sign in happens in your <b>default browser</b>, so you can use the account you're already logged into there. Spotify then hands the sign-in back to Vantage.</p>
        <p class="sm">Music plays through the Spotify app or the Spotify web player in your browser; Vantage shows it and controls it. Requires Spotify Premium.</p>
        ${hasId
          ? `<button class="btn primary" data-connect>${status === 'connecting' ? 'Waiting for your browser…' : 'Sign in with Spotify'}</button>`
          : `<button class="btn primary" data-setup>Set up Spotify (2 minutes)</button>`}
        ${message ? `<div class="sp-note bad">${esc(message)}</div>` : ''}
      </div>`;
  }

  function wireConnect() {
    const b = $('[data-connect]');
    if (b) b.onclick = connect;
    const s = $('[data-setup]');
    if (s) s.onclick = () => { ui.openDrawer(false); bus.emit('open-settings', 'music'); };
  }

  async function connect() {
    status = 'connecting';
    message = '';
    paintPanel();
    const r = await sp.connect();
    if (r.ok) {
      settings.music.spotifyConnected = true;
      bus.emit('spotify-connected');
      status = 'init';
      profile = r.data && r.data.profile;
      playlists = null;
      await poll();
      loadPlaylists(true);
      loadDevices();
    } else {
      status = 'disconnected';
      message = r.error;
      paintPanel();
    }
  }

  function wirePanel() {
    const body = ui.drawerBody();
    body.onpointerdown = () => { interacting = true; };
    body.onpointerup = body.onpointerleave = () => { interacting = false; };
    body.onclick = async (e) => {
      const a = e.target.closest('[data-a]');
      if (a) {
        const k = a.dataset.a;
        if (k === 'toggle') api.playPause();
        if (k === 'next') api.next();
        if (k === 'prev') api.prev();
        if (k === 'shuffle' && state) act('shuffle', !state.shuffle, (s) => { s.shuffle = !s.shuffle; });
        if (k === 'repeat' && state) {
          const nextMode = { off: 'context', context: 'track', track: 'off' }[state.repeat] || 'off';
          act('repeat', nextMode, (s) => { s.repeat = nextMode; });
        }
        return;
      }
      const card = e.target.closest('[data-uri]');
      if (card) { $$('.sp-card', body).forEach((c) => c.classList.toggle('on', c === card)); playContext(card.dataset.uri); return; }
      const dev = e.target.closest('[data-dev]');
      if (dev) { act('transfer', { device: dev.dataset.dev, play: true }); setTimeout(loadDevices, 1200); return; }
      const open = e.target.closest('[data-open]');
      if (open) { await sp.openPlayer(open.dataset.open); setTimeout(loadDevices, 4000); return; }
    };
    const track = $('.sp-track', body);
    if (track) track.onclick = (e) => {
      if (!state || state.idle) return;
      const r = track.getBoundingClientRect();
      const ms = ((e.clientX - r.left) / r.width) * state.duration;
      act('seek', ms, (s) => { s.progress = ms; s.at = Date.now(); });
    };
    const vol = $('.sp-vol input', body);
    if (vol) vol.oninput = () => {
      clearTimeout(volTimer);
      volTimer = setTimeout(() => act('volume', Number(vol.value), (s) => { if (s.device) s.device.volume = Number(vol.value); }), 250);
    };
  }

  async function loadPlaylists(force) {
    if (!connected()) return;
    if (!force && playlists && Date.now() - playlistsAt < 5 * 60000) return;
    const r = await sp.playlists();
    if (r.ok) { playlists = r.data; playlistsAt = Date.now(); } else { playlists = playlists || []; handleError(r); }
    if (drawerOpen) paintPanel();
  }

  async function loadDevices() {
    if (!connected()) return;
    const r = await sp.devices();
    if (r.ok) devices = r.data;
    if (drawerOpen) paintPanel();
  }

  const api = {
    name: 'Spotify',
    label: 'Spotify',
    color: '#1ed760',
    logo: icon.spotify,
    idleHint: () => (connected() ? 'Open the library to start Spotify' : 'Open the library to connect'),
    start() {
      poll();
      tickTimer = setInterval(tick, 1000);
      if (connected()) sp.me().then((r) => { if (r.ok) profile = r.data; });
    },
    destroy() {
      clearTimeout(pollTimer);
      clearInterval(tickTimer);
      clearInterval(devTimer);
      ui.drawerBody().onclick = null;
    },
    settings(n) {
      const was = connected();
      settings = n;
      if (connected() !== was || status === 'disconnected') { playlists = null; poll(); }
    },
    onDrawer(open) {
      drawerOpen = open;
      if (open) { paintPanel(); loadPlaylists(false); loadDevices(); }
    },
    playPause() {
      if (status === 'disconnected' || status === 'nodevice' || !state || state.idle) { ui.openDrawer(true); return; }
      act(state.playing ? 'pause' : 'play', null, (s) => { s.progress += s.playing ? Date.now() - s.at : 0; s.at = Date.now(); s.playing = !s.playing; });
    },
    next() { if (state && !state.idle) act('next'); },
    prev() { if (state && !state.idle) act('prev'); }
  };
  return api;
}
