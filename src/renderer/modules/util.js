export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function relTime(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h > 1 ? 's' : ''} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d > 1 ? 's' : ''} ago`;
}

export function fmtTime(date, clock24, withMinutes = true) {
  return new Intl.DateTimeFormat(undefined, {
    hour: clock24 ? '2-digit' : 'numeric',
    minute: withMinutes ? '2-digit' : undefined,
    hour12: !clock24
  }).format(date);
}

export function fmtDuration(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

let toastTimer;
export function toast(msg, onClick) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  t.style.pointerEvents = onClick ? 'auto' : 'none';
  t.style.cursor = onClick ? 'pointer' : 'default';
  t.onclick = onClick || null;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
}

// Tiny pub/sub so modules can react to each other (sun times -> accent, settings, etc.)
const subs = {};
export const bus = {
  on(evt, fn) { (subs[evt] ||= []).push(fn); },
  off(evt, fn) { subs[evt] = (subs[evt] || []).filter((f) => f !== fn); },
  emit(evt, data) { [...(subs[evt] || [])].forEach((fn) => fn(data)); }
};

// Temperature (°C) -> colour, used by forecast bars.
const STOPS = [[-15, [120, 160, 255]], [0, [100, 205, 255]], [10, [130, 236, 170]], [20, [255, 214, 90]], [30, [255, 138, 91]], [40, [255, 80, 100]]];
export function tempColor(c) {
  if (c <= STOPS[0][0]) return `rgb(${STOPS[0][1]})`;
  for (let i = 1; i < STOPS.length; i++) {
    if (c <= STOPS[i][0]) {
      const [t0, a] = STOPS[i - 1];
      const [t1, b] = STOPS[i];
      const k = (c - t0) / (t1 - t0);
      return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(',')})`;
    }
  }
  return `rgb(${STOPS[STOPS.length - 1][1]})`;
}
