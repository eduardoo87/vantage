import { $, bus, esc, toast } from './util.js';
import { icon } from './icons.js';

const v = window.vantage;
let settings;
let video, ms, sb, queue = [], mime = '';
let state = { state: 'connecting', demo: false };
let lastFrames = 0, fps = 0, kbps = 0;
let presetsLoaded = false;
let hasAudio = false;

export function initCamera(s) {
  settings = s;
  video = $('#camVideo');

  $('#btnSnap').innerHTML = icon.camera;
  $('#btnCamFull').innerHTML = icon.maximize;
  $$('.ptz-btn').forEach((b) => { b.innerHTML = icon.chevron; });

  const cam = $('#cam');
  const fill = localStorage.getItem('camFill') === '1';
  cam.classList.toggle('fill', fill);
  $('#btnFit').innerHTML = fill ? icon.fit : icon.fill;
  $('#btnFit').onclick = () => {
    const on = cam.classList.toggle('fill');
    localStorage.setItem('camFill', on ? '1' : '0');
    $('#btnFit').innerHTML = on ? icon.fit : icon.fill;
  };
  $('#btnCamFull').onclick = toggleCamOnly;
  cam.addEventListener('dblclick', (e) => {
    if (document.body.classList.contains('tablet')) return; // handled by the tap logic below
    if (!e.target.closest('button')) toggleCamOnly();
  });
  initTabletTaps(cam);
  $('#btnSnap').onclick = snapshot;
  $('#btnSound').onclick = toggleSound;
  paintSound();

  v.camera.onInit(({ codec, init, demo }) => setup(codec, init, demo));
  v.camera.onData((chunk) => { queue.push(chunk); pump(); });
  v.camera.onStatus(onStatus);
  v.camera.onStats((st) => { kbps = st.kbps; });

  video.addEventListener('playing', () => { if (state.state === 'live') overlay(false); });
  setInterval(tickStats, 1000);
  setInterval(glow, 200);
  initPtz();

  bus.on('settings', (n) => { settings = n; applyName(); presetsLoaded = false; updatePtzVisibility(); paintSound(); });
  bus.on('refresh', () => v.camera.start());
  applyName();
  v.camera.start();
}

const $$ = (sel) => [...document.querySelectorAll(sel)];

// ---------- Sound ----------
// Sound plays when the stream carries an audio track and the user hasn't muted it
// (remembered across restarts). The camera only sends audio with "Camera audio" on.
const soundWanted = () => localStorage.getItem('camSound') !== '0';

function paintSound() {
  const b = $('#btnSound');
  const on = hasAudio && soundWanted();
  video.muted = !on;
  b.innerHTML = on ? icon.volume : icon.muted;
  b.classList.toggle('on', on);
  b.classList.toggle('dim', !hasAudio);
  b.title = hasAudio ? (on ? 'Mute' : 'Unmute')
    : settings.camera.audio ? 'No sound from the camera' : 'Sound is off (Settings → Camera)';
}

function toggleSound() {
  if (!hasAudio) {
    if (!settings.camera.audio && !state.demo) toast('Turn on "Camera audio" in Settings → Camera to hear the camera.');
    else if (!settings.camera.audio) toast('Turn on "Camera audio" in Settings → Camera to hear a test tone.');
    else toast('The camera is not sending sound. Check that its microphone is on in the Tapo app.');
    return;
  }
  localStorage.setItem('camSound', soundWanted() ? '0' : '1');
  paintSound();
  if (!video.muted) video.play().catch(() => {});
  toast(video.muted ? 'Camera muted' : 'Camera sound on');
}

// Tablet mode: there is no hover, so a tap on the picture shows the controls (snapshot, fit,
// camera-only, joystick, presets) and they hide again after a few seconds without touches.
// A double tap switches camera-only view.
function initTabletTaps(cam) {
  let hideTimer = null;
  let lastTap = 0;
  let down = null;
  const tablet = () => document.body.classList.contains('tablet');
  const keepOpen = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => cam.classList.remove('show-controls'), 6000);
  };
  cam.addEventListener('pointerdown', (e) => {
    if (!tablet()) return;
    down = { x: e.clientX, y: e.clientY };
    if (e.target.closest('button, .ptz')) keepOpen(); // using the controls keeps them visible
  });
  cam.addEventListener('pointerup', (e) => {
    if (!tablet() || !down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12;
    down = null;
    if (moved || e.target.closest('button, .ptz, .ptz-presets, .cam-msg-actions')) return;
    const now = Date.now();
    if (now - lastTap < 320) {
      lastTap = 0;
      toggleCamOnly();
      return;
    }
    lastTap = now;
    const show = !cam.classList.contains('show-controls');
    cam.classList.toggle('show-controls', show);
    if (show) keepOpen(); else clearTimeout(hideTimer);
  });
  bus.on('tablet', (on) => { if (!on) { cam.classList.remove('show-controls'); clearTimeout(hideTimer); } });
}

function applyName() {
  $('#camName').textContent = settings.camera.name || 'Camera';
}

export function toggleCamOnly(force) {
  const dash = $('#dash');
  const on = typeof force === 'boolean' ? force : !dash.classList.contains('cam-only');
  dash.classList.toggle('cam-only', on);
  $('#btnCamFull').innerHTML = on ? icon.minimize : icon.maximize;
}

// ---------- Media Source pipeline ----------
function setup(codec, init, demo) {
  teardown();
  mime = `video/mp4; codecs="${codec}"`;
  state.demo = demo;
  hasAudio = /mp4a/.test(codec);
  paintSound();
  if (!window.MediaSource || !MediaSource.isTypeSupported(mime)) {
    onStatus({ state: 'error', message: `This system cannot play ${codec}.`, detail: 'Turn on "Transcode to H.264" in Settings → Camera.' });
    return;
  }
  queue = [init];
  ms = new MediaSource();
  video.src = URL.createObjectURL(ms);
  ms.addEventListener('sourceopen', () => {
    try {
      sb = ms.addSourceBuffer(mime);
      sb.mode = 'segments';
      sb.addEventListener('updateend', onUpdateEnd);
      sb.addEventListener('error', () => v.camera.start());
      pump();
    } catch (e) {
      onStatus({ state: 'error', message: 'Video decoder failed to start', detail: e.message });
    }
  }, { once: true });
}

function teardown() {
  queue = [];
  if (sb) { try { sb.removeEventListener('updateend', onUpdateEnd); } catch { /* ignore */ } }
  sb = null;
  if (ms) {
    try { if (ms.readyState === 'open') ms.endOfStream(); } catch { /* ignore */ }
    URL.revokeObjectURL(video.src);
  }
  ms = null;
}

function pump() {
  if (!sb || sb.updating || !queue.length || !ms || ms.readyState !== 'open') return;
  let buf;
  if (queue.length === 1) buf = queue[0];
  else {
    const total = queue.reduce((n, c) => n + c.byteLength, 0);
    buf = new Uint8Array(total);
    let o = 0;
    for (const c of queue) { buf.set(c, o); o += c.byteLength; }
  }
  queue = [];
  try {
    sb.appendBuffer(buf);
  } catch (e) {
    if (e.name === 'QuotaExceededError') {
      queue.unshift(buf);
      trim(true);
    } else {
      v.camera.start();
    }
  }
}

function onUpdateEnd() {
  if (!sb) return;
  const b = video.buffered;
  if (b.length) {
    const end = b.end(b.length - 1);
    const start = b.start(0);
    if (video.currentTime < start) video.currentTime = start;
    const lag = end - video.currentTime;
    pace(lag, start, end);
    // Smooth mode collects about a second of video before starting, so it starts with a reserve.
    if (video.paused && lag >= (settings.camera.playback === 'live' ? 0 : 1)) video.play().catch(() => {});
    if (trim(false)) return;
  }
  pump();
}

// How far behind the newest frame we play. A bigger reserve absorbs the bursts and short
// gaps of Wi-Fi delivery; 'live' keeps the delay lowest but stutters on any hiccup.
// Speed changes are small and use hysteresis so motion speed doesn't visibly flap.
const PACE = {
  smooth: { jump: 5, fast: 2.6, slow: 0.7, target: 1.5, up: 1.03, down: 0.97 },
  live: { jump: 1.5, fast: 0.6, slow: 0, target: 0.3, up: 1.08, down: 1 }
};
function pace(lag, start, end) {
  const p = PACE[settings.camera.playback] || PACE.smooth;
  if (lag > p.jump) { video.currentTime = Math.max(start, end - p.target); video.playbackRate = 1; return; }
  let rate = video.playbackRate;
  if (lag > p.fast) rate = p.up;
  else if (lag < p.slow) rate = p.down;
  else if ((rate > 1 && lag <= p.target) || (rate < 1 && lag >= p.target)) rate = 1;
  if (rate !== video.playbackRate) video.playbackRate = rate;
}

function trim(force) {
  const b = video.buffered;
  if (!sb || sb.updating || !b.length) return false;
  const start = b.start(0);
  if (force || video.currentTime - start > 30) {
    const until = Math.max(start + 0.1, video.currentTime - 8);
    if (until > start) { sb.remove(start, until); return true; }
  }
  return false;
}

// ---------- status & overlay ----------
function onStatus(st) {
  const failing = ['auth', 'offline', 'error'].includes(state.state);
  if (st.state === 'connecting' && st.attempt > 0 && failing) {
    // Keep the last error on screen while retrying instead of flashing "Connecting".
    $('#camMsgSub').textContent = `${state.message || ''}${state.detail ? `
${state.detail}` : ''}
Trying again…`;
    $('#camMsgIcon').classList.add('spin');
    return;
  }
  state = { ...state, ...st };
  const pill = $('#livePill');
  pill.classList.toggle('live', st.state === 'live');
  pill.classList.toggle('err', ['auth', 'offline', 'error'].includes(st.state));
  $('#liveText').textContent = st.state === 'live' ? (state.demo ? 'DEMO' : 'LIVE') : st.state === 'connecting' ? 'CONNECTING' : 'OFFLINE';
  bus.emit('camera-state', state);

  if (st.state === 'live') {
    state.message = ''; state.detail = '';
    if (!video.paused && video.readyState > 2) overlay(false);
    updatePtzVisibility();
    return;
  }
  const icons = { connecting: icon.loader, auth: icon.lock, offline: icon.wifiOff, error: icon.alert };
  const titles = { connecting: st.message || 'Connecting to camera', auth: 'Sign-in failed', offline: 'Camera offline', error: 'Stream problem' };
  let sub = st.state === 'connecting' ? '' : (st.message || '');
  if (st.detail && st.state !== 'connecting') sub += `\n${st.detail}`;
  if (st.retryIn) sub += `\nRetrying in ${Math.round(st.retryIn / 1000)}s…`;
  overlay(true, {
    icon: icons[st.state] || icon.alert,
    spin: st.state === 'connecting',
    title: titles[st.state] || 'Camera',
    sub,
    actions: st.state === 'connecting' ? '' : `<button class="btn sm" data-act="retry">Retry now</button><button class="btn sm primary" data-act="settings">Camera settings</button>`
  });
}

function overlay(show, o = {}) {
  const el = $('#camOverlay');
  el.classList.toggle('hide', !show);
  if (!show) return;
  $('#camMsgIcon').innerHTML = o.icon || '';
  $('#camMsgIcon').classList.toggle('spin', Boolean(o.spin));
  $('#camMsgTitle').textContent = o.title || '';
  $('#camMsgSub').textContent = o.sub || '';
  $('#camMsgActions').innerHTML = o.actions || '';
  $('#camMsgActions').onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'retry') v.camera.start();
    if (act === 'settings') bus.emit('open-settings', 'camera');
  };
}

function tickStats() {
  const q = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality() : null;
  if (q) { fps = Math.max(0, q.totalVideoFrames - lastFrames); lastFrames = q.totalVideoFrames; }
  const el = $('#camStats');
  if (state.state !== 'live' || !video.videoWidth) { el.textContent = ''; return; }
  const rate = kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} Mbps` : `${kbps} kbps`;
  el.textContent = `${video.videoWidth}×${video.videoHeight}  ·  ${fps} fps  ·  ${rate}`;
  bus.emit('camera-stats', { fps, kbps });
}

// Ambient light: sample the picture into a tiny canvas that is blurred behind the video.
function glow() {
  const c = $('#camGlow');
  const on = settings.display.ambientGlow && video.readyState >= 2 && !document.hidden;
  c.classList.toggle('off', !on);
  if (!on) return;
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
}

async function snapshot() {
  if (!video.videoWidth) return toast('No picture to capture yet');
  const c = document.createElement('canvas');
  c.width = video.videoWidth;
  c.height = video.videoHeight;
  c.getContext('2d').drawImage(video, 0, 0);
  try {
    const file = await v.camera.snapshot(c.toDataURL('image/png'));
    const cam = $('#cam');
    cam.animate([{ boxShadow: 'inset 0 0 0 200vmax rgba(255,255,255,.45)' }, { boxShadow: 'inset 0 0 0 200vmax rgba(255,255,255,0)' }], { duration: 450 });
    toast(`Snapshot saved — click to show`, () => v.app.showItem(file));
  } catch (e) {
    toast(`Snapshot failed: ${e.message}`);
  }
}

// ---------- pan / tilt ----------
function updatePtzVisibility() {
  const show = settings.camera.ptz && settings.camera.host && !state.demo && state.state === 'live';
  $('#ptz').hidden = !show;
  if (show && !presetsLoaded) loadPresets();
  if (!show) $('#ptzPresets').innerHTML = '';
}

async function loadPresets() {
  presetsLoaded = true;
  const r = await v.ptz.presets();
  if (!r.ok || !r.presets.length) return;
  $('#ptzPresets').innerHTML = r.presets.slice(0, 8).map((p) => `<button class="chip" data-token="${esc(p.token)}">${esc(p.name)}</button>`).join('');
  $('#ptzPresets').onclick = async (e) => {
    const t = e.target.closest('[data-token]');
    if (!t) return;
    const res = await v.ptz.goto(t.dataset.token);
    if (!res.ok) toast(`Preset failed: ${res.error}`);
  };
}

function initPtz() {
  let active = null;
  const stop = async () => {
    if (!active) return;
    active.classList.remove('active');
    active = null;
    await v.ptz.stop();
  };
  $$('.ptz-btn').forEach((b) => {
    b.addEventListener('pointerdown', async (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      active = b;
      b.classList.add('active');
      const r = await v.ptz.move(Number(b.dataset.x) * 0.6, Number(b.dataset.y) * 0.6);
      if (!r.ok) { toast(`Pan/tilt unavailable: ${r.error}`); b.classList.remove('active'); active = null; }
    });
    b.addEventListener('pointerup', stop);
    b.addEventListener('pointercancel', stop);
    b.addEventListener('lostpointercapture', stop);
  });
}
