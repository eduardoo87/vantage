import { $, bus, esc, relTime } from './util.js';

const v = window.vantage;
let settings;
let items = [];
let idx = 0;
let rotateTimer = null;
let progressAnim = null;
let paused = false;
let fetchTimer = null;

export function initNews(s) {
  settings = s;
  const hero = $('#hero');
  // Hovering pauses the rotation with a mouse. Touch has no real hover (a tap leaves a "sticky"
  // hover behind), so in tablet mode this is skipped.
  const tablet = () => document.body.classList.contains('tablet');
  hero.addEventListener('mouseenter', () => { if (tablet()) return; paused = true; progressAnim?.pause(); });
  hero.addEventListener('mouseleave', () => { if (!paused) return; paused = false; progressAnim?.play(); });

  // Swipe (finger or mouse drag) left/right to change headline.
  let swipe = null;
  let swallowClick = false;
  hero.addEventListener('pointerdown', (e) => { swallowClick = false; swipe = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  hero.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    const quick = Date.now() - swipe.t < 800;
    swipe = null;
    if (quick && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swallowClick = true;
      show(dx < 0 ? idx + 1 : idx - 1);
    }
  });
  hero.addEventListener('pointercancel', () => { swipe = null; });

  hero.addEventListener('click', (e) => {
    if (swallowClick) { swallowClick = false; return; }
    const nx = e.target.closest('[data-i]');
    if (nx) { show(Number(nx.dataset.i)); return; }
    if (items[idx]) v.app.openExternal(items[idx].link);
  });
  $('#tickerMove').addEventListener('click', (e) => {
    const sp = e.target.closest('[data-link]');
    if (sp) v.app.openExternal(sp.dataset.link);
  });
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('.modal:not([hidden])') || e.target.closest('input,textarea,select')) return;
    if (e.key === 'ArrowRight') show(idx + 1);
    if (e.key === 'ArrowLeft') show(idx - 1);
  });

  bus.on('settings', (n) => {
    const changed = JSON.stringify(n.news) !== JSON.stringify(settings.news);
    settings = n;
    if (changed) load(true);
  });
  bus.on('refresh', () => load(true));
  setInterval(() => { if (items[idx]) $('#heroTime').textContent = relTime(items[idx].published); }, 30000);
  load(false);
}

async function load(force) {
  clearTimeout(fetchTimer);
  const r = await v.news.get(force);
  fetchTimer = setTimeout(() => load(false), 10 * 60000);
  if (!r.ok || !r.items.length) {
    if (!items.length) {
      $('#heroTitle').textContent = settings.news.sources.length || settings.news.customFeeds.length ? 'Headlines unavailable right now' : 'No news sources selected';
      $('#heroSummary').textContent = r.ok ? (r.errors || []).join(' · ') : r.error;
    }
    return;
  }
  const currentLink = items[idx]?.link;
  items = r.items;
  const keep = items.findIndex((i) => i.link === currentLink);
  renderTicker();
  bus.emit('news-count', items.length);
  if (keep < 0) show(0); else idx = keep;
}

function show(i) {
  if (!items.length) return;
  idx = (i + items.length) % items.length;
  const it = items[idx];
  const media = $('#heroMedia');
  const old = [...media.children];
  const slide = document.createElement('div');
  slide.className = 'slide';
  slide.style.setProperty('--src', it.color);
  const reveal = () => {
    requestAnimationFrame(() => slide.classList.add('in'));
    setTimeout(() => old.forEach((o) => o.remove()), 1500);
  };
  if (it.image) {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onload = reveal;
    img.onerror = () => { slide.innerHTML = ''; slide.classList.add('noimg'); reveal(); };
    img.src = it.image;
    slide.appendChild(img);
  } else {
    slide.classList.add('noimg');
    setTimeout(reveal, 0);
  }
  media.appendChild(slide);

  const body = $('.hero-body');
  body.classList.remove('swap');
  void body.offsetWidth;
  body.classList.add('swap');
  const badge = $('#heroSrc');
  badge.textContent = it.source;
  badge.style.setProperty('--src', it.color);
  $('#heroTime').textContent = relTime(it.published);
  $('#heroTitle').textContent = it.title;
  $('#heroSummary').textContent = it.summary;

  // "Up next" queue
  const next = [1, 2, 3].map((k) => (idx + k) % items.length).filter((k) => k !== idx);
  $('#heroNext').innerHTML = `<div class="lbl">UP NEXT</div>` + next.map((k) => {
    const n = items[k];
    return `<div class="nx" data-i="${k}"><div class="th" style="${n.image ? `background-image:url('${esc(n.image)}')` : `background:linear-gradient(135deg, ${n.color}, #1a1d2b)`}"></div><div class="tx"><em>${esc(n.source)}</em>${esc(n.title)}</div></div>`;
  }).join('');
  // Preload the next hero image so the crossfade is instant.
  const pre = items[(idx + 1) % items.length];
  if (pre?.image) { const p = new Image(); p.src = pre.image; }

  restartRotation();
}

function restartRotation() {
  clearTimeout(rotateTimer);
  progressAnim?.cancel();
  const secs = Math.min(Math.max(Number(settings.news.rotateSeconds) || 12, 4), 120);
  const bar = $('#heroProgress');
  bar.innerHTML = '<i></i>';
  progressAnim = bar.firstChild.animate([{ width: '0%' }, { width: '100%' }], { duration: secs * 1000, easing: 'linear', fill: 'forwards' });
  if (paused) progressAnim.pause();
  progressAnim.onfinish = () => show(idx + 1);
}

function renderTicker() {
  const list = items.slice(0, 30);
  const html = list.map((i) => `<span data-link="${esc(i.link)}"><b>${esc(i.source.toUpperCase())}</b>${esc(i.title)}</span>`).join('');
  const move = $('#tickerMove');
  move.innerHTML = html + html; // duplicated for a seamless loop
  requestAnimationFrame(() => {
    const half = move.scrollWidth / 2;
    move.style.setProperty('--dur', `${Math.max(40, half / 70)}s`);
  });
}
