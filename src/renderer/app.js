import { $, bus, toast } from './modules/util.js';
import { icon } from './modules/icons.js';
import { WEATHER_DEFS } from './modules/icons.js';
import { initCamera, toggleCamOnly } from './modules/camera.js';
import { initClock } from './modules/clock.js';
import { initWeather } from './modules/weather.js';
import { initNews } from './modules/news.js';
import { initMusic } from './modules/music.js';
import { initSettings, open as openSettings } from './modules/settings-ui.js';
import { initRadioStore } from './modules/radio-ui.js';
import { initUpdates } from './modules/updates.js';

const v = window.vantage;
document.body.insertAdjacentHTML('afterbegin', WEATHER_DEFS);
document.body.classList.add(`os-${v.platform}`);

const settings = await v.settings.get();
let current = settings;
let sun = null;

initRadioStore(settings);
initSettings(settings);
initClock(settings);
initCamera(settings);
initWeather(settings);
initNews(settings);
initMusic(settings);
initUpdates();

bus.on('settings', (s) => { current = s; applyAccent(); applyTablet(); });
bus.on('sun', (t) => { sun = t; applyAccent(); });
v.app.onShortcut((k) => { if (k === 'refresh') bus.emit('refresh'); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#settings').hidden) toggleCamOnly(false);
});

// ---------- tablet mode ----------
// Off / On / Auto (on when the device has a touchscreen). Bigger touch targets, tap-to-show
// camera controls, swipe between headlines. The ticker button flips it on and off instantly.
const hasTouch = () => navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches;
export function tabletActive() {
  const m = current.display.tabletMode || 'off';
  return m === 'on' || (m === 'auto' && hasTouch());
}
function applyTablet() {
  const on = tabletActive();
  document.body.classList.toggle('tablet', on);
  const b = $('#btnTablet');
  b.innerHTML = icon.tablet;
  b.classList.toggle('on', on);
  b.title = on ? 'Tablet mode is on (tap to turn off)' : 'Tablet mode is off (tap to turn on)';
  bus.emit('tablet', on);
}
$('#btnTablet').onclick = async () => {
  const next = tabletActive() ? 'off' : 'on';
  current = await v.settings.save({ display: { tabletMode: next } });
  bus.emit('settings', current);
  toast(next === 'on' ? 'Tablet mode on' : 'Tablet mode off');
};
document.addEventListener('contextmenu', (e) => { if (document.body.classList.contains('tablet')) e.preventDefault(); });
applyTablet();

// ---------- time-of-day accent ----------
const PALETTES = {
  dawn:  ['#ff8a5b', '#ffc15e', '#ff5fa2'],
  day:   ['#5b8cff', '#3fd0ff', '#7b6bff'],
  dusk:  ['#ff6f91', '#ffb05e', '#9b6bff'],
  night: ['#7c6cff', '#3fa8ff', '#c06cff']
};
function applyAccent() {
  const root = document.documentElement.style;
  let pal;
  if (current.display.dynamicAccent && sun) {
    const now = Date.now();
    const H = 3600000;
    if (Math.abs(now - sun.sunrise) < H) pal = PALETTES.dawn;
    else if (Math.abs(now - sun.sunset) < H) pal = PALETTES.dusk;
    else if (now > sun.sunrise && now < sun.sunset) pal = PALETTES.day;
    else pal = PALETTES.night;
  } else {
    const a = current.display.accent || '#7c8cff';
    pal = [a, '#3fd0ff', '#ff6fb5'];
  }
  root.setProperty('--accent', pal[0]);
  root.setProperty('--accent-2', pal[1]);
  root.setProperty('--accent-3', pal[2]);
}
applyAccent();
setInterval(applyAccent, 60000);

// ---------- status strip ----------
let camState = 'connecting';
let newsCount = 0;
bus.on('camera-state', (s) => { camState = s.demo && s.state === 'live' ? 'demo' : s.state; renderStatus(); });
bus.on('news-count', (n) => { newsCount = n; renderStatus(); });
function renderStatus() {
  const camCls = camState === 'live' ? '' : camState === 'connecting' || camState === 'demo' ? 'mid' : 'bad';
  const camTxt = { live: 'Camera live', demo: 'Demo feed', connecting: 'Connecting' }[camState] || 'Camera offline';
  $('#tickerStatus').innerHTML = `<span><i class="${camCls}"></i>${camTxt}</span>${newsCount ? `<span><i></i>${newsCount} stories</span>` : ''}${powerHtml()}`;
}

// ---------- power (battery / plugged in) ----------
// Battery Status API: UPower on Linux, the OS on Windows/macOS. A PC with no battery reports
// "charging, 100 %" and simply shows as plugged in.
let power = null;
function powerHtml() {
  if (!power) return '';
  const pct = Math.round(power.level * 100);
  if (power.charging) {
    return `<span class="pwr ac" title="Plugged in${pct < 100 ? `, charging (${pct} %)` : ''}">${icon.plug}${pct < 100 ? `${pct}%` : 'Plugged in'}</span>`;
  }
  const cls = pct <= 15 ? 'crit' : pct <= 30 ? 'low' : 'bat';
  return `<span class="pwr ${cls}" title="Running on battery">${icon.battery}<b style="--lvl:${pct}"></b>On battery · ${pct}%</span>`;
}
(async () => {
  if (!navigator.getBattery) return;
  try {
    const b = await navigator.getBattery();
    const update = (announce) => {
      const was = power ? power.charging : null;
      power = { level: b.level, charging: b.charging };
      renderStatus();
      if (announce && was !== null && was !== b.charging) toast(b.charging ? 'Plugged in' : 'Running on battery');
    };
    b.addEventListener('chargingchange', () => update(true));
    b.addEventListener('levelchange', () => {
      const before = power ? Math.round(power.level * 100) : 100;
      update(false);
      const now = Math.round(b.level * 100);
      if (!b.charging && ((before > 20 && now <= 20) || (before > 10 && now <= 10))) toast(`Battery low: ${now}%. Plug in the charger.`);
    });
    update(false);
  } catch { /* no battery API */ }
})();
renderStatus();

// ---------- idle cursor ----------
let idleTimer;
const wake = () => {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (current.display.hideCursor && $('#settings').hidden && !$('#drawer').classList.contains('open')) document.body.classList.add('idle');
  }, 3500);
};
['mousemove', 'mousedown', 'keydown', 'wheel'].forEach((e) => document.addEventListener(e, wake, { passive: true }));
wake();

// First run: nothing configured yet -> open camera settings once.
if (!settings.camera.host && !settings.camera.demo && !settings.meta.demoFlag && !localStorage.getItem('welcomed')) {
  localStorage.setItem('welcomed', '1');
  setTimeout(() => openSettings('camera'), 900);
}
