import { $, bus, esc, toast } from './util.js';
import { icon } from './icons.js';

// Checks GitHub for a newer release shortly after start and every 6 hours. When one exists an
// "Update" pill appears in the bottom bar; it opens a small card with the release notes and
// an "Update now" button (download, verify, install, restart — see src/main/updater.js).

const v = window.vantage;
let info = null;

export function initUpdates() {
  const btn = document.createElement('button');
  btn.id = 'btnUpdate';
  btn.className = 'upd-btn';
  btn.hidden = true;
  $('#btnTablet').before(btn);
  btn.onclick = openCard;

  v.update.onProgress((p) => {
    btn.hidden = false;
    btn.disabled = true;
    btn.innerHTML = `${icon.download}<span>${esc(p.message)}</span>`;
    btn.style.setProperty('--pct', `${p.pct || 0}%`);
    btn.classList.add('busy');
  });

  bus.on('update-check', async (cb) => cb(await check()));
  setTimeout(check, 15000);
  setInterval(check, 6 * 3600 * 1000);
}

async function check() {
  const r = await v.update.check();
  if (r.ok) info = r;
  paintButton();
  return r;
}

function paintButton() {
  const btn = $('#btnUpdate');
  if (!btn || btn.classList.contains('busy')) return;
  btn.hidden = !(info && info.available);
  if (info && info.available) {
    btn.innerHTML = `${icon.download}<span>Update ${esc(info.latest)}</span>`;
    btn.title = `Vantage ${info.latest} is available (you have ${info.current})`;
  }
}

function openCard() {
  if (!info) return;
  document.querySelector('.upd-card')?.remove();
  const card = document.createElement('div');
  card.className = 'upd-card';
  const notes = String(info.notes || '').replace(/\r/g, '').split('\n').filter((l) => l.trim() && !/^#+\s*$/.test(l) && !/full changelog|^<!--/i.test(l)).slice(0, 8)
    .map((l) => `<li>${esc(l.replace(/^[-*#\s]+/, '').replace(/\*\*/g, '').replace(/https?:\/\/\S+/g, '').trim())}</li>`).join('');
  const how = {
    deb: 'Downloads the new version, asks for your password to install it, then restarts Vantage.',
    appimage: 'Downloads the new version, replaces this AppImage and restarts Vantage.',
    setup: 'Downloads the new installer, installs it and restarts Vantage.',
    portable: 'Downloads the new portable app to your Downloads folder.',
    dmg: 'Downloads the new version and opens it; drag Vantage into Applications.',
    source: 'This copy runs from source: update it with git pull and npm install.'
  }[info.mode] || '';
  card.innerHTML = `
    <div class="upd-head">${icon.download}<div><b>Vantage ${esc(info.latest)} is available</b><span>You have ${esc(info.current)}</span></div></div>
    ${notes ? `<ul class="upd-notes">${notes}</ul>` : ''}
    <p class="upd-how">${esc(how)}</p>
    <div class="upd-actions">
      <button class="btn ghost sm" data-a="page" type="button">Release page</button>
      <button class="btn ghost sm" data-a="later" type="button">Later</button>
      <button class="btn primary sm" data-a="go" type="button">${info.mode === 'source' ? 'Open release page' : 'Update now'}</button>
    </div>`;
  document.body.appendChild(card);
  const close = () => card.remove();
  card.onclick = async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'later') return close();
    if (a === 'page') { v.app.openExternal(info.url); return close(); }
    close();
    const btn = $('#btnUpdate');
    btn.disabled = true;
    btn.classList.add('busy');
    btn.innerHTML = `${icon.download}<span>Starting…</span>`;
    const r = await v.update.install();
    btn.classList.remove('busy');
    btn.disabled = false;
    btn.style.removeProperty('--pct');
    paintButton();
    toast(r.ok ? r.message : `Update failed: ${r.error}`);
  };
  setTimeout(() => document.addEventListener('mousedown', function away(ev) {
    if (!card.contains(ev.target) && ev.target.id !== 'btnUpdate') { close(); document.removeEventListener('mousedown', away); }
  }), 0);
}
