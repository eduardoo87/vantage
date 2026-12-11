import { $, bus, esc } from './util.js';
import { icon } from './icons.js';
import { createYouTube } from './music-ytm.js';
import { createSpotify } from './music-spotify.js';
import { createRadio } from './music-radio.js';

// Shared mini player + slide-out drawer. The actual source is a "provider":
//   YouTube Music – embedded web player (<webview>)
//   Spotify       – official Web API, controlling the Spotify app / browser web player
//   Radio         – internet radio stations by country (Radio Browser directory)
// Each provider calls ui.render(info) with { title, artist, album, art, playing, t, d } or null.

let settings;
let provider = null;
let providerId = '';
let lastTitle = null;

const ui = {
  render,
  setIdleText(title, sub) {
    lastTitle = null;
    $('#musicTitle').innerHTML = `<span>${esc(title)}</span>`;
    $('#musicTitle').classList.remove('marquee');
    $('#musicArtist').textContent = sub;
  },
  drawerBody: () => $('#drawerBody'),
  openDrawer: (open) => toggleDrawer(open)
};

export function initMusic(s) {
  settings = s;
  $('#mPrev').innerHTML = icon.prev;
  $('#mNext').innerHTML = icon.next;
  $('#mPlay').innerHTML = icon.play;
  $('#drawerClose').innerHTML = icon.x;
  $('#drawerHome').innerHTML = icon.home;

  $('#mOpen').onclick = () => toggleDrawer();
  $('#drawerClose').onclick = () => toggleDrawer(false);
  $('#drawerHome').onclick = () => provider && provider.home && provider.home();
  $('#mPlay').onclick = () => (provider ? provider.playPause() : null);
  $('#mNext').onclick = () => provider && provider.next();
  $('#mPrev').onclick = () => provider && provider.prev();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleDrawer(false); });

  bus.on('settings', (n) => { settings = n; apply(); });
  apply();
}

function apply() {
  const id = settings.music.provider;
  $('#music').hidden = id === 'none';
  if (id === providerId) { provider && provider.settings && provider.settings(settings); return; }

  if (provider) provider.destroy();
  provider = null;
  providerId = id;
  toggleDrawer(false);
  $('#drawerBody').innerHTML = '';
  render(null, true);
  if (id === 'none') return;

  provider = id === 'spotify' ? createSpotify(ui, settings) : id === 'radio' ? createRadio(ui, settings) : createYouTube(ui, settings);
  $('#musicSrc').innerHTML = provider.label;
  $('#musicSrc').style.color = provider.color;
  $('.drawer-title').innerHTML = `<span style="width:20px;height:20px;display:inline-flex">${provider.logo}</span>${provider.name}`;
  $('#drawerHome').hidden = !provider.home;
  $('#music').dataset.provider = id;
  provider.start();
}

export function toggleDrawer(force) {
  const d = $('#drawer');
  const open = typeof force === 'boolean' ? force : !d.classList.contains('open');
  if (open && provider) provider.onDrawer(true);
  if (!open && provider && d.classList.contains('open')) provider.onDrawer(false);
  d.classList.toggle('open', open && Boolean(provider));
  d.setAttribute('aria-hidden', String(!open));
}

function render(info, force = false) {
  const titleEl = $('#musicTitle');
  if (!info) {
    if (lastTitle !== '' || force) {
      titleEl.innerHTML = '<span>Nothing playing</span>';
      titleEl.classList.remove('marquee');
      $('#musicArtist').textContent = provider && provider.idleHint ? provider.idleHint() : 'Open the library to pick something';
      $('#musicArt').style.backgroundImage = '';
      $('#musicArt').innerHTML = icon.music;
      $('#musicArt').classList.remove('has-art');
      $('#musicBg').classList.remove('on');
      lastTitle = '';
    }
    $('#eq').classList.remove('on');
    $('#mPlay').innerHTML = icon.play;
    $('#musicBar').style.width = '0%';
    return;
  }
  if (info.title !== lastTitle) {
    lastTitle = info.title;
    const t = esc(info.title);
    titleEl.innerHTML = `<span>${t}</span>`;
    const long = titleEl.scrollWidth > titleEl.clientWidth + 4;
    titleEl.classList.toggle('marquee', long);
    if (long) titleEl.innerHTML = `<span>${t}&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;${t}&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;</span>`;
    $('#musicArtist').textContent = [info.artist, info.album].filter(Boolean).join(' · ');
  }
  const art = info.art && /^https:\/\//.test(info.art) ? info.art : '';
  if ($('#musicArt').dataset.art !== art) {
    $('#musicArt').dataset.art = art;
    $('#musicArt').style.backgroundImage = art ? `url("${art}")` : '';
    $('#musicArt').classList.toggle('has-art', Boolean(art));
    $('#musicBg').style.backgroundImage = art ? `url("${art}")` : '';
    $('#musicBg').classList.toggle('on', Boolean(art));
  }
  $('#eq').classList.toggle('on', info.playing);
  $('#mPlay').innerHTML = info.playing ? icon.pause : icon.play;
  $('#musicBar').style.width = info.d ? `${Math.min(100, (info.t / info.d) * 100)}%` : '0%';
}
