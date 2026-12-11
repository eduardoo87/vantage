import { $, bus, esc } from './util.js';
import { icon } from './icons.js';

// Shared radio pieces: favourites store and the station browser (country + search + list).
// Used by Settings → Music and by the radio drawer on the dashboard.

const v = window.vantage;
let settings = null;

export function initRadioStore(s) {
  settings = s;
  bus.on('settings', (n) => { settings = n; });
  // Station logos that fail to load fall back to the initials tile (no inline handlers: CSP).
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && t.closest('.rd-art, .rd-card-art')) t.remove();
  }, true);
}

export const favourites = () => (settings.music.radio && settings.music.radio.favorites) || [];
export const isFav = (id) => favourites().some((f) => f.id === id);

async function saveRadio(patch) {
  const radio = { ...(settings.music.radio || {}), ...patch };
  const n = await v.settings.save({ music: { radio } });
  bus.emit('settings', n);
  return n;
}

export async function toggleFav(st) {
  const list = favourites();
  const on = !isFav(st.id);
  const next = on ? [...list, slim(st)] : list.filter((f) => f.id !== st.id);
  await saveRadio({ favorites: next });
  return on;
}
export const removeFav = (id) => saveRadio({ favorites: favourites().filter((f) => f.id !== id) });
export const moveFav = (id, dir) => {
  const list = [...favourites()];
  const i = list.findIndex((f) => f.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return null;
  [list[i], list[j]] = [list[j], list[i]];
  return saveRadio({ favorites: list });
};

const slim = (s) => ({ id: s.id, name: s.name, url: s.url, favicon: s.favicon, country: s.country, cc: s.cc, tags: s.tags, codec: s.codec, bitrate: s.bitrate });

export function defaultCountry() {
  const saved = settings.music.radio && settings.music.radio.country;
  if (saved) return saved;
  const m = /,\s*([A-Z]{2})$/.exec(settings.location.label || '');
  if (m) return m[1];
  const r = /-([A-Z]{2})$/i.exec(navigator.language || '');
  return r ? r[1].toUpperCase() : 'GB';
}

export const flag = (cc) => (/^[A-Z]{2}$/i.test(cc || '') ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌐');

// Station logo, or a coloured tile with initials when the station has none (or it fails).
export function art(st, cls = 'rd-art') {
  const initials = esc(String(st.name || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '♪');
  let h = 0;
  for (const c of String(st.name || '')) h = (h * 31 + c.charCodeAt(0)) % 360;
  const img = st.favicon ? `<img src="${esc(st.favicon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '';
  return `<span class="${cls}" style="--h:${h}"><i>${initials}</i>${img}</span>`;
}

export const describe = (st) => [st.tags && st.tags.slice(0, 2).join(', '), st.bitrate ? `${st.bitrate} kbps` : '', st.codec].filter(Boolean).join(' · ');

let countryList = null;
async function loadCountries() {
  if (countryList) return countryList;
  const r = await v.radio.countries();
  if (!r.ok) throw new Error(r.error);
  countryList = r.countries;
  return countryList;
}

// Station browser. opts.onPlay(station) plays a station right away (dashboard drawer only).
export function createBrowser(el, opts = {}) {
  let country = defaultCountry();
  let query = '';
  let offset = 0;
  let results = [];
  let timer = null;
  let seq = 0;

  el.innerHTML = `
    <div class="rd-browse">
      <div class="rd-filters">
        <label class="rd-country"><select data-country><option>${esc(country)}</option></select></label>
        <label class="rd-search">${icon.search}<input type="search" data-q placeholder="Search name or genre (jazz, news, rock…)" spellcheck="false"></label>
      </div>
      <div class="rd-list" data-list><div class="rd-empty">Loading stations…</div></div>
      <button class="btn ghost sm rd-more" type="button" data-more hidden>Show more</button>
    </div>`;
  const sel = el.querySelector('[data-country]');
  const list = el.querySelector('[data-list]');
  const more = el.querySelector('[data-more]');

  loadCountries().then((cs) => {
    sel.innerHTML = `<option value="">🌐 All countries</option>` + cs.map((c) => `<option value="${c.code}" ${c.code === country ? 'selected' : ''}>${flag(c.code)} ${esc(c.name)} (${c.count.toLocaleString()})</option>`).join('');
    if (!cs.some((c) => c.code === country)) { country = ''; sel.value = ''; }
  }).catch(() => { sel.innerHTML = `<option value="${esc(country)}">${flag(country)} ${esc(country)}</option>`; });

  sel.onchange = () => {
    country = sel.value;
    saveRadio({ country }).catch(() => {});
    reload();
  };
  el.querySelector('[data-q]').oninput = (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { query = e.target.value; reload(); }, 400);
  };
  more.onclick = () => { offset += 60; fetchPage(true); };

  list.onclick = async (e) => {
    const row = e.target.closest('[data-id]');
    if (!row) return;
    const st = results.find((s) => s.id === row.dataset.id);
    if (!st) return;
    if (e.target.closest('[data-fav]')) {
      const btn = e.target.closest('[data-fav]');
      btn.disabled = true;
      const on = await toggleFav(st);
      btn.innerHTML = on ? icon.starOn : icon.star;
      btn.classList.toggle('on', on);
      btn.title = on ? 'Remove from your stations' : 'Add to your stations';
      btn.disabled = false;
      if (opts.onFavChange) opts.onFavChange();
      return;
    }
    if (opts.onPlay) opts.onPlay(st);
  };

  function rowHtml(st) {
    const on = isFav(st.id);
    return `<div class="rd-row" data-id="${esc(st.id)}" ${opts.onPlay ? 'role="button" tabindex="0"' : ''}>
      ${art(st)}
      <div class="rd-meta"><b>${esc(st.name)}</b><span>${country ? '' : `${flag(st.cc)} `}${esc(describe(st)) || '&nbsp;'}</span></div>
      ${opts.onPlay ? `<span class="rd-play">${icon.play}</span>` : ''}
      <button type="button" class="rd-fav ${on ? 'on' : ''}" data-fav title="${on ? 'Remove from your stations' : 'Add to your stations'}">${on ? icon.starOn : icon.star}</button>
    </div>`;
  }

  async function fetchPage(append) {
    const my = ++seq;
    if (!append) list.innerHTML = '<div class="rd-empty">Loading stations…</div>';
    more.hidden = true;
    const r = await v.radio.stations({ country, query, offset });
    if (my !== seq) return;
    if (!r.ok) { list.innerHTML = `<div class="rd-empty">${esc(r.error)}</div>`; return; }
    results = append ? [...results, ...r.stations] : r.stations;
    list.innerHTML = results.length ? results.map(rowHtml).join('') : `<div class="rd-empty">No stations found${query ? ` for “${esc(query)}”` : ''}.</div>`;
    more.hidden = r.stations.length < 50;
  }
  function reload() { offset = 0; fetchPage(false); }
  reload();

  return { refreshStars() { list.querySelectorAll('[data-id]').forEach((row) => { const on = isFav(row.dataset.id); const b = row.querySelector('[data-fav]'); b.innerHTML = on ? icon.starOn : icon.star; b.classList.toggle('on', on); }); } };
}
