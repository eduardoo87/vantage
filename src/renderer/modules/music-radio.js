import { $, bus, esc, toast } from './util.js';
import { icon } from './icons.js';
import { favourites, createBrowser, art, describe, flag } from './radio-ui.js';

// Internet radio provider. Plays through the main-process relay (see src/main/radio.js),
// which also reports the song title (ICY metadata) when the station sends it.
// ⏮ ⏭ on the mini player switch between "your stations" (the starred favourites).

const v = window.vantage;

export function createRadio(ui) {
  const audio = new Audio();
  audio.preload = 'none';
  let vol = Math.min(1, Math.max(0, Number(localStorage.getItem('radioVol') ?? 0.8)));
  audio.volume = vol;

  let station = load();
  let song = '';
  let status = 'idle';        // idle | connecting | playing | error
  let error = '';
  let drawerOpen = false;
  let browser = null;
  let stall = null;

  function load() { try { return JSON.parse(localStorage.getItem('radioStation') || 'null'); } catch { return null; } }

  const offMeta = v.radio.onMeta((m) => {
    if (m.error) { status = 'error'; error = m.error; }
    if (typeof m.title === 'string') song = m.title;
    paint();
  });

  audio.addEventListener('playing', () => { status = 'playing'; error = ''; clearTimeout(stall); paint(); });
  audio.addEventListener('waiting', () => {
    if (status !== 'playing') return;
    clearTimeout(stall);
    // Live stream stuck for a while: reconnect.
    stall = setTimeout(() => { if (station && localStorage.getItem('radioPlaying') === '1') play(station, true); }, 12000);
  });
  audio.addEventListener('error', () => {
    if (!audio.getAttribute('src')) return;
    status = 'error';
    error = error || 'This station is not available right now';
    paint();
  });

  async function play(st, quiet) {
    if (!st) { ui.openDrawer(true); return; }
    station = st;
    localStorage.setItem('radioStation', JSON.stringify(st));
    localStorage.setItem('radioPlaying', '1');
    if (!quiet) song = '';
    status = 'connecting';
    error = '';
    paint();
    const r = await v.radio.play(st);
    if (station !== st) return; // switched again meanwhile
    if (!r.ok) { status = 'error'; error = r.error; paint(); return; }
    audio.src = r.src;
    audio.volume = vol;
    audio.play().catch(() => {
      if (station === st && status === 'connecting') { status = 'error'; error = error || 'Could not play this station'; paint(); }
    });
  }

  function stop() {
    localStorage.setItem('radioPlaying', '0');
    clearTimeout(stall);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    v.radio.stop();
    status = 'idle';
    paint();
  }

  function step(dir) {
    const list = favourites();
    if (!list.length) { toast('Star some stations first (Library → Find stations)'); ui.openDrawer(true); return; }
    const i = station ? list.findIndex((f) => f.id === station.id) : -1;
    const next = list[(i + dir + list.length) % list.length];
    play(next);
    toast(`📻 ${next.name}`);
  }

  // ---------- mini player ----------
  function info() {
    if (!station) return null;
    const where = [station.country ? `${flag(station.cc)} ${station.country}` : ''].filter(Boolean).join('');
    let title = station.name;
    let artist = status === 'connecting' ? 'Connecting…' : status === 'error' ? error : where;
    if (song && status === 'playing') {
      const m = /^(.+?)\s+-\s+(.+)$/.exec(song);
      title = m ? m[2] : song;
      artist = m ? `${m[1]} · ${station.name}` : station.name;
    }
    return { title, artist, album: '', art: station.favicon, playing: status === 'playing' || status === 'connecting', t: 0, d: 0 };
  }

  function paint() {
    const i = info();
    if (i) ui.render(i); else ui.render(null);
    $('#music').classList.toggle('radio-live', status === 'playing');
    if (drawerOpen) paintNow();
  }

  // ---------- drawer ----------
  function renderDrawer() {
    const body = ui.drawerBody();
    body.innerHTML = `
      <div class="rd">
        <div class="rd-now" id="rdNow"></div>
        <div class="rd-sec"><h4>Your stations</h4><span class="rd-hint">Tap to play · ⏮ ⏭ on the dashboard switch between these</span></div>
        <div class="rd-grid" id="rdGrid"></div>
        <div class="rd-sec"><h4>Find stations</h4></div>
        <div id="rdDrawerBrowser"></div>
      </div>`;
    paintNow();
    paintGrid();
    browser = createBrowser($('#rdDrawerBrowser'), { onPlay: (st) => play(st), onFavChange: paintGrid });
    $('#rdGrid').onclick = (e) => {
      const c = e.target.closest('[data-id]');
      if (!c) return;
      const st = favourites().find((f) => f.id === c.dataset.id);
      if (st) play(st);
    };
  }

  function paintNow() {
    const el = $('#rdNow');
    if (!el) return;
    if (!station) {
      el.innerHTML = `<div class="rd-now-empty">${icon.radio}<div><b>Pick a station</b><span>Star stations you like below; they appear in “Your stations”.</span></div></div>`;
      return;
    }
    const playingish = status === 'playing' || status === 'connecting';
    const sub = status === 'error' ? `<span class="bad">${esc(error)}</span>` : status === 'connecting' ? '<span>Connecting…</span>' : song ? `<span class="song">${esc(song)}</span>` : `<span>${esc(describe(station)) || '&nbsp;'}</span>`;
    el.innerHTML = `
      ${art(station, 'rd-art big')}
      <div class="rd-now-meta">
        <div class="rd-live ${status === 'playing' ? 'on' : ''}"><i></i>${status === 'playing' ? 'LIVE' : status === 'connecting' ? 'TUNING' : 'RADIO'}</div>
        <b>${esc(station.name)}</b>${sub}
        <em>${flag(station.cc)} ${esc(station.country || '')}</em>
      </div>
      <div class="rd-now-ctrl">
        <button class="icon-btn" data-a="prev" title="Previous station">${icon.prev}</button>
        <button class="sp-play" data-a="toggle" title="${playingish ? 'Stop' : 'Play'}">${playingish ? icon.pause : icon.play}</button>
        <button class="icon-btn" data-a="next" title="Next station">${icon.next}</button>
        <label class="rd-vol">${icon.volume}<input type="range" min="0" max="100" value="${Math.round(vol * 100)}" data-vol></label>
      </div>`;
    el.onclick = (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'toggle') api.playPause();
      else step(b.dataset.a === 'next' ? 1 : -1);
    };
    el.querySelector('[data-vol]').oninput = (e) => {
      vol = Number(e.target.value) / 100;
      audio.volume = vol;
      localStorage.setItem('radioVol', String(vol));
    };
  }

  function paintGrid() {
    const g = $('#rdGrid');
    if (!g) return;
    const list = favourites();
    g.innerHTML = list.length
      ? list.map((st) => `<button class="rd-card ${station && station.id === st.id ? 'on' : ''}" data-id="${esc(st.id)}">${art(st, 'rd-card-art')}<b>${esc(st.name)}</b><span>${flag(st.cc)} ${esc((st.tags || [])[0] || st.country || '')}</span></button>`).join('')
      : '<div class="rd-empty">No stations yet. Use the star (☆) next to a station below.</div>';
  }

  const onSettings = () => { if (drawerOpen) { paintGrid(); browser && browser.refreshStars(); } };
  bus.on('settings', onSettings);

  const api = {
    name: 'Radio',
    label: 'Radio',
    color: '#ffb547',
    logo: icon.radio,
    idleHint: () => (favourites().length ? 'Press play to start your station' : 'Open the library to pick stations'),
    start() {
      paint();
      // Resume after a restart if the radio was on.
      if (station && localStorage.getItem('radioPlaying') === '1') play(station);
    },
    destroy() {
      stop();
      offMeta();
      bus.off('settings', onSettings);
      drawerOpen = false;
    },
    settings() { onSettings(); },
    onDrawer(open) {
      drawerOpen = open;
      if (open) renderDrawer();
    },
    home() { renderDrawer(); },
    playPause() {
      if (status === 'playing' || status === 'connecting') stop();
      else play(station || favourites()[0]);
    },
    next() { step(1); },
    prev() { step(-1); }
  };
  return api;
}
