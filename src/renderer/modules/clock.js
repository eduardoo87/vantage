import { $, bus, fmtTime, fmtDuration } from './util.js';

let settings;
let sunTimes = null; // { sunrise: Date, sunset: Date, nextSunrise: Date }
let lastChars = [];

export function initClock(s) {
  settings = s;
  bus.on('settings', (n) => { settings = n; lastChars = []; render(); });
  bus.on('sun', (t) => { sunTimes = t; renderArc(); });
  const loop = () => {
    render();
    setTimeout(loop, 1000 - (Date.now() % 1000) + 5);
  };
  loop();
  setInterval(renderArc, 30000);
  window.addEventListener('resize', () => requestAnimationFrame(renderArc));
}

function render() {
  const now = new Date();
  const c24 = settings.units.clock24;
  let h = now.getHours();
  let ampm = '';
  if (!c24) { ampm = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; }
  const hh = c24 ? String(h).padStart(2, '0') : String(h);
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const chars = [...hh, ':', ...mm];

  const el = $('#clockTime');
  if (chars.length !== lastChars.length) {
    el.innerHTML = chars.map((ch) => (ch === ':' ? '<span class="colon">:</span>' : `<span class="d">${ch}</span>`)).join('')
      + `<span class="sec">${ss}</span>${ampm ? `<span class="ampm">${ampm}</span>` : ''}`;
  } else {
    const spans = el.children;
    chars.forEach((ch, i) => {
      if (ch !== lastChars[i] && ch !== ':') {
        spans[i].textContent = ch;
        spans[i].classList.remove('tick');
        void spans[i].offsetWidth;
        spans[i].classList.add('tick');
      }
    });
    el.querySelector('.sec').textContent = ss;
    const ap = el.querySelector('.ampm');
    if (ap) ap.textContent = ampm;
  }
  lastChars = chars;

  if (now.getSeconds() === 0 || !$('#clockDate').textContent) {
    const wd = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(now);
    const rest = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(now);
    $('#clockDate').innerHTML = `<b>${wd}</b>, ${rest}`;
    if (now.getMinutes() % 5 === 0) renderArc();
  }
}

function renderArc() {
  const box = $('#sunArc');
  if (!sunTimes) { box.innerHTML = ''; return; }
  const now = Date.now();
  const { sunrise, sunset, nextSunrise } = sunTimes;
  const c24 = settings.units.clock24;
  const isDay = now >= sunrise && now <= sunset;
  const t = Math.min(1, Math.max(0, (now - sunrise) / (sunset - sunrise)));

  box.innerHTML = `
    <svg>
      <defs>
        <linearGradient id="arcGrad" x1="0" x2="1"><stop offset="0" stop-color="#ff8a5b"/><stop offset=".5" stop-color="#ffd86b"/><stop offset="1" stop-color="#ff8a5b"/></linearGradient>
        <linearGradient id="arcFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd86b" stop-opacity=".28"/><stop offset="1" stop-color="#ffd86b" stop-opacity="0"/></linearGradient>
        <clipPath id="arcClip"><rect x="0" y="0" width="0" height="0" id="arcClipRect"/></clipPath>
      </defs>
      <line id="arcHorizon" stroke="rgba(255,255,255,.14)" stroke-dasharray="2 4"/>
      <path id="arcBase" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="1.5" stroke-dasharray="3 5"/>
      <path id="arcArea" fill="url(#arcFill)" clip-path="url(#arcClip)"/>
      <path id="arcDone" fill="none" stroke="url(#arcGrad)" stroke-width="2.5" stroke-linecap="round" ${isDay ? '' : 'opacity=".3"'}/>
      <g id="sunDot" ${isDay ? '' : 'opacity="0"'}>
        <circle r="10" fill="#ffd86b" opacity=".18"/><circle r="5.5" fill="#ffe08a"/>
      </g>
    </svg>
    <div class="sun-meta">
      <span>↑ ${fmtTime(sunrise, c24)}</span>
      <span>${isDay ? `${fmtDuration(sunset - now)} of daylight left` : `Sunrise in ${fmtDuration((now > sunset ? nextSunrise : sunrise) - now)}`}</span>
      <span>${fmtTime(sunset, c24)} ↓</span>
    </div>`;

  // Geometry follows the real pixel size so the arc spans the panel without distortion.
  const svg = box.querySelector('svg');
  const r = svg.getBoundingClientRect();
  const W = Math.max(120, Math.round(r.width));
  const H = Math.max(36, Math.round(r.height));
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const base = H - 4;
  const apex = 9;
  const d = `M8 ${base} Q${W / 2} ${2 * apex - base} ${W - 8} ${base}`;
  const hz = box.querySelector('#arcHorizon');
  hz.setAttribute('x1', '0'); hz.setAttribute('x2', String(W)); hz.setAttribute('y1', String(base)); hz.setAttribute('y2', String(base));
  const basePath = box.querySelector('#arcBase');
  basePath.setAttribute('d', d);
  box.querySelector('#arcArea').setAttribute('d', `${d} Z`);
  const done = box.querySelector('#arcDone');
  done.setAttribute('d', d);
  const len = basePath.getTotalLength();
  const at = basePath.getPointAtLength(len * t);
  done.setAttribute('stroke-dasharray', `${len * t} ${len}`);
  const clip = box.querySelector('#arcClipRect');
  clip.setAttribute('width', String(at.x));
  clip.setAttribute('height', String(H));
  box.querySelector('#sunDot').setAttribute('transform', `translate(${at.x} ${at.y})`);
}
