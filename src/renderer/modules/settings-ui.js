import { $, $$, bus, esc } from './util.js';
import { icon } from './icons.js';
import { createBrowser, favourites, removeFav, moveFav, art, describe, flag } from './radio-ui.js';

const v = window.vantage;
let current;   // saved settings (public view)
let draft;     // edited copy
let tab = 'camera';

const ACCENTS = ['#7c8cff', '#3fd0ff', '#3ee08f', '#ffb547', '#ff6fb5', '#ff5e57', '#b18cff'];

export function initSettings(s) {
  current = s;
  $('#settingsClose').innerHTML = icon.x;
  $('#btnSettings').innerHTML = icon.gear;
  $('#btnSettings').onclick = () => open();
  $('#settingsClose').onclick = close;
  $('#settingsCancel').onclick = close;
  $('#settingsSave').onclick = save;
  $('#settings').addEventListener('mousedown', (e) => { if (e.target.id === 'settings') close(); });
  $('#tabs').onclick = (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    collect();
    tab = b.dataset.tab;
    render();
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#settings').hidden) close(); });
  bus.on('open-settings', (t) => open(t));
  bus.on('spotify-connected', () => { current.music.spotifyConnected = true; });
  // Settings saved elsewhere (e.g. the tablet button) must not be undone by a later Save here.
  bus.on('settings', (n) => {
    current = n;
    // Radio stations are saved the moment they change; keep an open form in step.
    if (draft) draft.music.radio = JSON.parse(JSON.stringify(n.music.radio || {}));
    if (!$('#settings').hidden && tab === 'music') paintRadioFavs();
  });
  v.app.onShortcut((k) => { if (k === 'settings') ($('#settings').hidden ? open() : close()); });
}

export function open(t) {
  draft = JSON.parse(JSON.stringify(current));
  draft.camera.password = '';
  if (t) tab = t;
  $('#settings').hidden = false;
  render();
}

function close() { $('#settings').hidden = true; }

async function save() {
  collect();
  const btn = $('#settingsSave');
  btn.disabled = true;
  try {
    current = await v.settings.save(draft);
    bus.emit('settings', current);
    close();
  } finally {
    btn.disabled = false;
  }
}

// ---------- form helpers ----------
const field = (label, input) => `<label class="field"><span>${label}</span>${input}</label>`;
const text = (name, val, ph = '', type = 'text') => `<input type="${type}" name="${name}" value="${esc(val ?? '')}" placeholder="${esc(ph)}" spellcheck="false">`;
const toggle = (name, on, title, sub = '') => `<label class="toggle"><div><div class="tt">${title}</div>${sub ? `<div class="ts">${sub}</div>` : ''}</div><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span class="switch"></span></label>`;
const seg = (name, val, opts) => `<div class="seg">${opts.map(([k, l]) => `<label><input type="radio" name="${name}" value="${k}" ${String(val) === String(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;

function render() {
  $$('#tabs [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const f = $('#settingsForm');
  f.innerHTML = ({ camera, weather, news, music, display })[tab]();
  f.onsubmit = (e) => e.preventDefault();
  const note = current.meta.encryptionAvailable ? '' : 'No system keychain detected: the camera password will be stored unencrypted in the app data folder.';
  $('#footNote').innerHTML = `<button class="btn ghost sm" id="btnQuit" type="button">Quit Vantage</button> ${esc(note)}`;
  $('#btnQuit').onclick = () => v.app.quit();
  wire[tab]?.();
}

function camera() {
  const c = draft.camera;
  return `
    <h3>Tapo camera</h3>
    <p class="hint">In the Tapo app open the camera → <b>Settings → Advanced settings → Camera account</b> and create a username and password. Use that account here — not your TP-Link cloud login. The stream is read from <code>rtsp://IP:554/stream1</code>.</p>
    <div class="row">${field('Display name', text('camera.name', c.name, 'Living Room'))}${field('Camera IP address', text('camera.host', c.host, '192.168.1.50'))}</div>
    <div class="row">${field('Camera account username', text('camera.username', c.username, 'username'))}${field('Camera account password', text('camera.password', '', c.hasPassword ? '•••••••• (saved — leave blank to keep)' : 'password', 'password'))}</div>
    <div class="row">
      ${field('Stream quality', seg('camera.stream', c.stream, [['stream1', 'High (2K)'], ['stream2', 'Low (360p)']]))}
      ${field('RTSP port', text('camera.port', c.port, '554', 'number'))}
    </div>
    <div class="row one">${field('Playback', seg('camera.playback', c.playback || 'smooth', [['smooth', 'Smooth (≈1.5 s delay)'], ['live', 'Lowest delay']]))}</div>
    <div style="display:flex;gap:10px;align-items:center;margin:4px 0 4px">
      <button class="btn sm" type="button" id="btnTest">Test connection</button>
      ${c.hasPassword ? '<button class="btn ghost sm" type="button" id="btnClearPw">Forget saved password</button>' : ''}
    </div>
    <div class="result" id="testResult"></div>
    <div style="height:10px"></div>
    ${toggle('camera.ptz', c.ptz, 'Pan & tilt controls', 'On-screen joystick and presets over ONVIF (Tapo uses port 2020).')}
    ${toggle('camera.transcode', c.transcode, 'Transcode to H.264', 'Only for cameras set to H.265 (Test connection tells you). Uses a lot of CPU and makes video less smooth.')}
    ${toggle('camera.audio', c.audio, 'Camera audio', 'Plays the camera microphone. Mute it with the speaker button on the camera.')}
    ${toggle('camera.demo', c.demo, 'Demo feed', 'Show a generated test picture instead of the camera.')}
    <div style="height:14px"></div>
    <div class="row">${field('ONVIF port', text('camera.onvifPort', c.onvifPort, '2020', 'number'))}${field('Custom ffmpeg path (optional)', text('camera.ffmpegPath', c.ffmpegPath || '', 'Bundled ffmpeg is used when empty'))}</div>`;
}

function weather() {
  const l = draft.location;
  const u = draft.units;
  return `
    <h3>Location</h3>
    <p class="hint">Automatic mode looks up your public IP address. On a VPN this can point to the VPN exit instead of your home — use a manual city then.</p>
    <div class="row one">${field('Mode', seg('location.mode', l.mode, [['auto', 'Detect from IP'], ['manual', 'Choose a city']]))}</div>
    <div id="locAuto" ${l.mode === 'auto' ? '' : 'hidden'}><div class="result" id="detected">Detecting…</div></div>
    <div id="locManual" ${l.mode === 'manual' ? '' : 'hidden'}>
      <div style="display:flex;gap:10px;align-items:flex-end">
        <div style="flex:1">${field('Search city', text('geoq', '', 'e.g. London, Bucharest, New York'))}</div>
        <button class="btn sm" type="button" id="btnGeo" style="height:44px">Search</button>
      </div>
      <div class="result ok" id="locChosen" ${l.lat != null ? '' : 'hidden'}>Selected: ${esc(l.label || '')}</div>
      <div class="geo-results" id="geoResults"></div>
    </div>
    <div style="height:18px"></div>
    <h3>Units</h3>
    <div class="row" style="margin-top:10px">
      ${field('Temperature', seg('units.temperature', u.temperature, [['celsius', '°C'], ['fahrenheit', '°F']]))}
      ${field('Wind speed', seg('units.wind', u.wind, [['kmh', 'km/h'], ['mph', 'mph'], ['ms', 'm/s']]))}
    </div>
    <div class="row">${field('Clock', seg('units.clock24', String(u.clock24), [['true', '24-hour'], ['false', '12-hour']]))}</div>
    <p class="hint">Weather data: Open-Meteo (free, no account needed).</p>`;
}

function news() {
  const n = draft.news;
  const cat = current.meta.newsCatalog || [];
  const box = (g) => cat.filter((c) => c.group === g).map((c) => `<label class="check"><input type="checkbox" name="src" value="${c.id}" ${n.sources.includes(c.id) ? 'checked' : ''}>${esc(c.name)}</label>`).join('');
  return `
    <h3>BBC</h3><p class="hint">Headlines from all selected feeds are merged, newest first.</p>
    <div class="checks">${box('BBC')}</div>
    <h3>Other providers</h3><div style="height:8px"></div>
    <div class="checks">${box('Other')}</div>
    <div class="row one">${field('Custom RSS / Atom feeds (one URL per line)', `<textarea name="news.customFeeds" placeholder="https://example.com/feed.xml">${esc((n.customFeeds || []).join('\n'))}</textarea>`)}</div>
    <div class="row">${field('Seconds per headline', text('news.rotateSeconds', n.rotateSeconds, '12', 'number'))}</div>`;
}

function music() {
  const m = draft.music;
  return `
    <h3>Music player</h3>
    <p class="hint">Pick where music comes from. You can switch any time; the mini player on the dashboard works the same for all of them.</p>
    <div class="row one">${field('Provider', seg('music.provider', m.provider, [['radio', 'Radio'], ['ytmusic', 'YouTube Music'], ['spotify', 'Spotify'], ['none', 'Off']]))}</div>

    <div id="mRadio" ${m.provider === 'radio' ? '' : 'hidden'}>
      <p class="hint">Live radio from around the world (the free Radio Browser directory, about 50,000 stations). Tap the <b>star</b> on stations you like: they become <b>your stations</b>, and the ⏮ ⏭ buttons on the dashboard switch between them. The song title shows when the station sends it.</p>
      <h3>Your stations</h3>
      <div class="rd-favs" id="rdFavs"></div>
      <h3>Find stations</h3>
      <div id="rdBrowser"></div>
    </div>

    <div id="mYt" ${m.provider === 'ytmusic' ? '' : 'hidden'}>
      <p class="hint">YouTube Music plays inside Vantage. Open <b>Library</b> on the music card and pick something. Google doesn't allow signing in from apps that embed a browser, so it plays without your account.</p>
      <button class="btn sm" type="button" id="btnMusicClear">Clear YouTube Music data</button>
    </div>

    <div id="mSp" ${m.provider === 'spotify' ? '' : 'hidden'}>
      <div class="sp-status ${m.spotifyConnected ? 'on' : ''}" id="spStatus">
        <span class="dot"></span><span class="grow" id="spStatusText">${m.spotifyConnected ? 'Connected' : 'Not connected'}</span>
        <button class="btn sm ${m.spotifyConnected ? 'ghost' : 'primary'}" type="button" id="btnSpConnect">${m.spotifyConnected ? 'Disconnect' : 'Sign in with Spotify'}</button>
      </div>
      <p class="hint">You sign in in your <b>default browser</b>, with the account you're already logged into, and Spotify hands the sign-in back to Vantage. Music plays from the Spotify app or the Spotify web player in your browser; Vantage shows it and controls it. Needs <b>Spotify Premium</b>.</p>
      <h3>One-time setup</h3>
      <div class="steps">
        <div class="step">Open the <b>Spotify developer dashboard</b>, sign in and choose <b>Create app</b>. Any name and description will do.
          <div style="margin-top:8px"><button class="btn sm" type="button" id="btnSpDash">Open dashboard</button></div></div>
        <div class="step">Under <b>Redirect URIs</b> add exactly this address, tick <b>Web API</b>, and save:
          <div><span class="copy"><span id="spRedirect">http://127.0.0.1:43821/callback</span><button type="button" id="btnSpCopy">Copy</button></span></div></div>
        <div class="step">Open the app's <b>Settings</b>, copy the <b>Client ID</b> and paste it here:
          <div style="margin-top:8px">${text('music.spotifyClientId', m.spotifyClientId, 'e.g. 1a2b3c4d5e6f…')}</div></div>
        <div class="step">Press <b>Sign in with Spotify</b> above, approve in the browser, then come back and press <b>Save</b>.</div>
      </div>
      <p class="hint">Spotify personal apps need the app owner to have Premium, and allow up to 5 accounts. Add any other account under <b>User Management</b> in the dashboard.</p>
      <div class="result" id="spResult"></div>
    </div>`;
}

function display() {
  const d = draft.display;
  const mod = current.meta.platform === 'darwin' ? '⌘' : 'Ctrl';
  return `
    <h3>Display</h3><div style="height:6px"></div>
    <div class="row one" style="margin:6px 0 4px">${field('Tablet mode', seg('display.tabletMode', d.tabletMode || 'off', [['off', 'Off'], ['on', 'On'], ['auto', 'Auto (touchscreen)']]))}</div>
    <p class="hint">Bigger buttons, tap the camera to show its controls, swipe headlines left and right. The tablet button next to the gear on the dashboard switches it on and off.</p>
    ${toggle('display.fullscreen', d.fullscreen, 'Start in full screen', 'Toggle any time with F11.')}
    ${toggle('display.keepAwake', d.keepAwake, 'Keep the screen awake', 'Stops the laptop dimming or sleeping while Vantage is open.')}
    ${toggle('display.hideCursor', d.hideCursor, 'Hide the mouse pointer when idle')}
    ${toggle('display.ambientGlow', d.ambientGlow, 'Ambient glow', 'Camera colours spill softly around the picture.')}
    ${toggle('display.dynamicAccent', d.dynamicAccent, 'Time-of-day colours', 'Accent shifts through dawn, day, dusk and night using your local sunrise and sunset.')}
    <div style="height:16px"></div>
    ${field('Accent colour (when time-of-day colours are off)', `<div class="swatches">${ACCENTS.map((c) => `<label><input type="radio" name="display.accent" value="${c}" ${d.accent === c ? 'checked' : ''}><span style="background:${c}"></span></label>`).join('')}</div>`)}
    <div style="height:20px"></div>
    <h3>Shortcuts</h3>
    <p class="hint" style="line-height:2.1">
      <span class="kbd">F11</span> full screen &nbsp; <span class="kbd">${mod} ,</span> settings &nbsp; <span class="kbd">F5</span> refresh everything<br>
      <span class="kbd">← →</span> previous / next headline &nbsp; <span class="kbd">Double-click camera</span> camera only &nbsp; <span class="kbd">Esc</span> close panels
    </p>
    <div style="height:14px"></div>
    <h3>About &amp; updates</h3>
    <div class="sp-status" id="updRow"><span class="dot"></span><span class="grow" id="updText">Vantage</span>
      <button class="btn sm" type="button" id="btnUpdCheck">Check for updates</button></div>
    <p class="hint">Vantage checks for a new version shortly after it starts and every 6 hours. When there is one, an <b>Update</b> button appears in the bottom bar.</p>`;
}

// ---------- behaviour per tab ----------
const wire = {
  async display() {
    $('#updText').textContent = `Vantage ${await v.app.version()}`;
    $('#btnUpdCheck').onclick = () => {
      const b = $('#btnUpdCheck');
      b.disabled = true;
      b.textContent = 'Checking…';
      bus.emit('update-check', (r) => {
        b.disabled = false;
        b.textContent = 'Check for updates';
        const row = $('#updRow');
        if (!row) return;
        row.classList.toggle('on', Boolean(r.ok && !r.available));
        $('#updText').textContent = !r.ok ? `Could not check: ${r.error}`
          : r.available ? `Vantage ${r.latest} is available (you have ${r.current}). Use the Update button in the bottom bar.`
          : `Vantage ${r.current} is up to date`;
      });
    };
  },
  camera() {
    $('#btnTest').onclick = async () => {
      collect();
      const r = $('#testResult');
      r.className = 'result';
      r.textContent = 'Connecting…';
      const res = await v.camera.test({ ...draft.camera });
      r.className = `result ${res.ok ? 'ok' : 'bad'}`;
      r.textContent = res.ok
        ? `${res.message}${res.needsTranscode ? '\nThis camera sends H.265: turn on "Transcode to H.264" below.'
          : draft.camera.transcode ? '\nThis camera already sends H.264, so "Transcode to H.264" has been switched off (smoother, less CPU). Save to apply.' : ''}`
        : `${res.message}${res.detail ? `\n${res.detail}` : ''}`;
      if (res.ok && res.needsTranscode) { draft.camera.transcode = true; $('[name="camera.transcode"]').checked = true; }
      else if (res.ok && draft.camera.transcode) { draft.camera.transcode = false; $('[name="camera.transcode"]').checked = false; }
    };
    const clr = $('#btnClearPw');
    if (clr) clr.onclick = () => { draft.camera.clearPassword = true; clr.textContent = 'Password will be removed on Save'; clr.disabled = true; };
  },
  async weather() {
    const modeChange = () => {
      const m = $('[name="location.mode"]:checked').value;
      draft.location.mode = m;
      $('#locAuto').hidden = m !== 'auto';
      $('#locManual').hidden = m !== 'manual';
    };
    $$('[name="location.mode"]').forEach((r) => { r.onchange = modeChange; });
    const search = async () => {
      const q = $('[name="geoq"]').value;
      const box = $('#geoResults');
      box.innerHTML = '<div class="hint">Searching…</div>';
      const r = await v.weather.geocode(q);
      if (!r.ok || !r.results.length) { box.innerHTML = `<div class="hint">${r.ok ? 'No matches' : esc(r.error)}</div>`; return; }
      box.innerHTML = r.results.map((p, i) => `<button type="button" data-i="${i}">${esc(p.label)} <span style="color:var(--faint)">· ${p.lat.toFixed(2)}, ${p.lon.toFixed(2)}</span></button>`).join('');
      box.onclick = (e) => {
        const b = e.target.closest('[data-i]');
        if (!b) return;
        const p = r.results[Number(b.dataset.i)];
        Object.assign(draft.location, { lat: p.lat, lon: p.lon, label: p.label, mode: 'manual' });
        $$('button', box).forEach((x) => x.classList.toggle('sel', x === b));
        $('#locChosen').hidden = false;
        $('#locChosen').textContent = `Selected: ${p.label}`;
      };
    };
    $('#btnGeo').onclick = search;
    $('[name="geoq"]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
    const r = await v.weather.locate();
    const det = $('#detected');
    if (det) {
      det.className = `result ${r.ok ? 'ok' : 'bad'}`;
      det.textContent = r.ok ? `Detected: ${r.label}  (${r.lat.toFixed(2)}, ${r.lon.toFixed(2)})` : `Could not detect location: ${r.error}`;
    }
  },
  async music() {
    const show = () => {
      const p = $('[name="music.provider"]:checked').value;
      draft.music.provider = p;
      $('#mYt').hidden = p !== 'ytmusic';
      $('#mSp').hidden = p !== 'spotify';
      $('#mRadio').hidden = p !== 'radio';
      if (p === 'radio' && !$('#rdBrowser').childElementCount) createBrowser($('#rdBrowser'));
    };
    paintRadioFavs();
    if (draft.music.provider === 'radio') createBrowser($('#rdBrowser'));
    $('#rdFavs').onclick = async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const id = b.closest('[data-id]').dataset.id;
      if (b.dataset.act === 'rm') await removeFav(id);
      else await moveFav(id, b.dataset.act === 'up' ? -1 : 1);
      const br = $('#rdBrowser .rd-list');
      if (br) br.querySelectorAll('[data-id]').forEach((row) => {
        if (row.dataset.id === id) { const f = row.querySelector('[data-fav]'); f.classList.remove('on'); f.innerHTML = icon.star; }
      });
    };
    $$('[name="music.provider"]').forEach((r) => { r.onchange = show; });
    $('#btnMusicClear').onclick = async (e) => {
      await v.music.clear();
      e.target.textContent = 'Cleared';
    };
    $('#btnSpDash').onclick = () => v.app.openExternal('https://developer.spotify.com/dashboard');

    const info = await v.spotify.info();
    if (!$('#spRedirect')) return; // tab changed while waiting
    $('#spRedirect').textContent = info.redirectUri;
    $('#btnSpCopy').onclick = (e) => {
      navigator.clipboard.writeText(info.redirectUri)
        .then(() => { e.target.textContent = 'Copied'; })
        .catch(() => { e.target.textContent = 'Select and copy'; });
    };

    const setStatus = (on, label) => {
      draft.music.spotifyConnected = on;
      current.music.spotifyConnected = on;
      $('#spStatus').classList.toggle('on', on);
      $('#spStatusText').textContent = label || (on ? 'Connected' : 'Not connected');
      const b = $('#btnSpConnect');
      b.textContent = on ? 'Disconnect' : 'Sign in with Spotify';
      b.classList.toggle('primary', !on);
      b.classList.toggle('ghost', on);
      b.disabled = false;
    };
    if (info.connected) {
      const me = await v.spotify.me();
      if ($('#spStatus')) setStatus(true, me.ok ? `Connected as ${me.data.name}` : 'Connected');
    } else {
      setStatus(false);
    }

    $('#btnSpConnect').onclick = async () => {
      const res = $('#spResult');
      if (draft.music.spotifyConnected) {
        await v.spotify.disconnect();
        setStatus(false);
        res.className = 'result';
        res.textContent = 'Disconnected. Your Spotify account is no longer linked to Vantage.';
        return;
      }
      const id = $('[name="music.spotifyClientId"]').value.trim();
      if (!/^[0-9a-f]{32}$/i.test(id)) {
        res.className = 'result bad';
        res.textContent = 'Paste the 32-character Client ID from your Spotify app first (step 3).';
        return;
      }
      draft.music.spotifyClientId = id;
      const b = $('#btnSpConnect');
      b.disabled = true;
      b.textContent = 'Waiting for browser…';
      res.className = 'result';
      res.textContent = 'Your browser opened Spotify. Approve access there, then come back here.';
      const r = await v.spotify.connect(id);
      if (!$('#spStatus')) return;
      if (r.ok) {
        setStatus(true, `Connected as ${r.data.profile ? r.data.profile.name : 'your account'}`);
        res.className = 'result ok';
        res.textContent = 'Spotify is connected. Press Save to start using it.';
        draft.music.provider = 'spotify';
      } else {
        setStatus(false);
        res.className = 'result bad';
        res.textContent = r.code === 'CLIENT' || /redirect/i.test(r.error)
          ? `${r.error}\nCheck the Client ID, and that the redirect address from step 2 is saved in your Spotify app.`
          : r.error;
      }
    };
  }
};

function paintRadioFavs() {
  const el = $('#rdFavs');
  if (!el) return;
  const list = favourites();
  el.innerHTML = list.length
    ? list.map((st, i) => `<div class="rd-fav-row" data-id="${esc(st.id)}">${art(st)}<div class="rd-meta"><b>${esc(st.name)}</b><span>${flag(st.cc)} ${esc(describe(st))}</span></div>
        <button type="button" class="icon-btn sm" data-act="up" title="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="icon-btn sm" data-act="down" title="Move down" ${i === list.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="icon-btn sm" data-act="rm" title="Remove">${icon.x}</button></div>`).join('')
    : '<div class="rd-empty">No stations yet. Star some below.</div>';
}

// Read form controls back into the draft.
function collect() {
  const f = $('#settingsForm');
  if (!f) return;
  for (const el of f.querySelectorAll('input[name], select[name], textarea[name]')) {
    const name = el.name;
    if (name === 'geoq') continue;
    if (name === 'src') continue;
    if (el.type === 'radio' && !el.checked) continue;
    const [grp, key] = name.split('.');
    if (!key || !draft[grp]) continue;
    let val;
    if (el.type === 'checkbox') val = el.checked;
    else if (el.type === 'number') val = el.value === '' ? draft[grp][key] : Number(el.value);
    else val = el.value;
    if (name === 'units.clock24') val = val === 'true';
    if (name === 'news.customFeeds') val = val.split(/\s+/).filter(Boolean);
    if (name === 'camera.password' && !val) continue;
    draft[grp][key] = val;
  }
  if (tab === 'news') draft.news.sources = $$('input[name="src"]:checked', f).map((i) => i.value);
}
