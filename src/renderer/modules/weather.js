import { $, bus, esc, fmtTime, relTime, tempColor } from './util.js';
import { icon, weatherIcon, wmo } from './icons.js';

let settings;
let last = null;
let timer;

// Open-Meteo returns wall-clock times of the forecast location; convert with its UTC offset.
function at(str, offset) {
  const [d, t = '00:00'] = str.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return new Date(Date.UTC(y, mo - 1, da, h, mi) - offset * 1000);
}

export function initWeather(s) {
  settings = s;
  bus.on('settings', (n) => {
    const changed = JSON.stringify(n.location) + JSON.stringify(n.units) !== JSON.stringify(settings.location) + JSON.stringify(settings.units);
    settings = n;
    if (changed) refresh();
  });
  bus.on('refresh', refresh);
  refresh();
  setInterval(() => { if (last) $('#wUpdated').textContent = `Updated ${relTime(last.fetchedAt)}`; }, 60000);
}

export async function refresh() {
  clearTimeout(timer);
  const r = await window.vantage.weather.get();
  if (!r.ok) {
    if (!last) {
      $('#wLoc').innerHTML = `${icon.pin}<span>Weather</span>`;
      $('#wCond').textContent = 'Unavailable';
      $('#wMetrics').innerHTML = `<div class="w-error" style="grid-column:1/-1">Could not load weather (${esc(r.error)}). Retrying in a minute.</div>`;
    }
    timer = setTimeout(refresh, 60000);
    return;
  }
  last = r;
  render(r);
  timer = setTimeout(refresh, 15 * 60000);
}

function render({ location, data, aqi, fetchedAt }) {
  const u = settings.units;
  const off = data.utc_offset_seconds || 0;
  const cur = data.current;
  const daily = data.daily;
  const deg = '°';
  const windU = { kmh: 'km/h', mph: 'mph', ms: 'm/s' }[u.wind] || 'km/h';
  const info = wmo(cur.weather_code);

  $('#wLoc').innerHTML = `${icon.pin}<span>${esc(location.label || 'Your location')}</span><span class="tag">${location.source === 'manual' ? 'SET' : 'AUTO'}</span>`;
  $('#wUpdated').textContent = `Updated ${relTime(fetchedAt)}`;
  $('#wIcon').innerHTML = weatherIcon(cur.weather_code, cur.is_day, true);
  $('#wTemp').innerHTML = `${Math.round(cur.temperature_2m)}<sup>${deg}${u.temperature === 'fahrenheit' ? 'F' : 'C'}</sup>`;
  $('#wCond').textContent = info.label;
  $('#wHiLo').textContent = `H ${Math.round(daily.temperature_2m_max[0])}${deg}  ·  L ${Math.round(daily.temperature_2m_min[0])}${deg}`;

  const aqiInfo = aqiLabel(aqi && aqi.eu);
  const uv = cur.uv_index ?? daily.uv_index_max?.[0];
  $('#wMetrics').innerHTML = [
    metric(icon.thermo, 'Feels', `${Math.round(cur.apparent_temperature)}${deg}`),
    metric(icon.droplet, 'Humidity', `${Math.round(cur.relative_humidity_2m)}<small>%</small>`),
    metric(icon.wind, 'Wind', `<span class="wind-arrow" style="transform:rotate(${(cur.wind_direction_10m + 180) % 360}deg)">${icon.arrow}</span>${Math.round(cur.wind_speed_10m)}<small>${windU}</small>`),
    metric(icon.sun, 'UV', uv != null ? `${Math.round(uv)} <small>${uvLabel(uv)}</small>` : '—'),
    metric(icon.leaf, 'Air', aqiInfo ? `<span class="aqi-dot" style="background:${aqiInfo.color}"></span>${aqi.eu} <small>${aqiInfo.label}</small>` : '—'),
    metric(icon.umbrella, 'Rain', `${daily.precipitation_probability_max?.[0] ?? 0}<small>%</small>`)
  ].join('');

  renderHourly(data, off);
  renderDaily(data, off, cur.temperature_2m);

  // Sun times drive the clock's daylight arc and the time-of-day accent colour.
  const sunrise = at(daily.sunrise[0], off);
  const sunset = at(daily.sunset[0], off);
  const nextSunrise = daily.sunrise[1] ? at(daily.sunrise[1], off) : new Date(sunrise.getTime() + 86400000);
  bus.emit('sun', { sunrise, sunset, nextSunrise });
  bus.emit('weather', { code: cur.weather_code, isDay: cur.is_day });
}

function metric(ic, k, v) {
  return `<div class="metric"><div class="k">${ic}${k}</div><div class="v">${v}</div></div>`;
}

function uvLabel(uv) {
  if (uv < 3) return 'Low';
  if (uv < 6) return 'Mod';
  if (uv < 8) return 'High';
  if (uv < 11) return 'V.High';
  return 'Extreme';
}

function aqiLabel(v) {
  if (v == null) return null;
  if (v <= 20) return { label: 'Good', color: '#3ee08f' };
  if (v <= 40) return { label: 'Fair', color: '#9be15d' };
  if (v <= 60) return { label: 'Mod', color: '#ffd23f' };
  if (v <= 80) return { label: 'Poor', color: '#ff9f43' };
  if (v <= 100) return { label: 'V.Poor', color: '#ff5e57' };
  return { label: 'Bad', color: '#b24bf3' };
}

function renderHourly(data, off) {
  const h = data.hourly;
  const nowHour = data.current.time.slice(0, 13);
  let start = h.time.findIndex((t) => t.slice(0, 13) >= nowHour);
  if (start < 0) start = 0;
  const N = 8;
  const STEP = 2;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const k = start + i * STEP;
    if (k >= h.time.length) break;
    pts.push({ time: at(h.time[k], off), temp: h.temperature_2m[k], code: h.weather_code[k], day: h.is_day[k], pop: h.precipitation_probability[k] });
  }
  if (!pts.length) return;
  const temps = pts.map((p) => p.temp);
  const min = Math.min(...temps);
  const max = Math.max(...temps);
  const span = Math.max(max - min, 2);
  const y = (t) => 82 - ((t - min) / span) * 64; // percent within plot area
  const x = (i) => ((i + 0.5) / pts.length) * 100;

  // Smooth curve (Catmull-Rom -> cubic bezier) in a 100x100 box stretched to the panel.
  const P = pts.map((p, i) => [x(i), y(p.temp)]);
  const ext = [[P[0][0] - (P[1] ? P[1][0] - P[0][0] : 10), P[0][1]], ...P, [P[P.length - 1][0] + (P.length > 1 ? P[P.length - 1][0] - P[P.length - 2][0] : 10), P[P.length - 1][1]]];
  let d = `M${P[0][0]},${P[0][1]}`;
  for (let i = 1; i < ext.length - 2; i++) {
    const [p0, p1, p2, p3] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(2)},${c1[1].toFixed(2)} ${c2[0].toFixed(2)},${c2[1].toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  const area = `${d} L${P[P.length - 1][0]},100 L${P[0][0]},100 Z`;
  const c24 = settings.units.clock24;

  $('#wHourly').innerHTML = `
    <svg class="curve" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs>
        <linearGradient id="hrFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--accent-2);stop-opacity:.35"/><stop offset="1" style="stop-color:var(--accent-2);stop-opacity:0"/></linearGradient>
        <linearGradient id="hrLine" x1="0" x2="1"><stop offset="0" style="stop-color:var(--accent-2)"/><stop offset="1" style="stop-color:var(--accent)"/></linearGradient>
      </defs>
      <path d="${area}" fill="url(#hrFill)"/>
      <path d="${d}" fill="none" stroke="url(#hrLine)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round"/>
    </svg>
    <div class="hours" style="grid-template-columns:repeat(${pts.length},1fr)">
      ${pts.map((p, i) => `
        <div class="hour">
          <div class="plot"><span class="t" style="top:${y(p.temp)}%">${Math.round(p.temp)}°</span><span class="pt${i === 0 ? ' now' : ''}" style="top:${y(p.temp)}%"></span></div>
          <div class="bottom">
            <span class="ico">${weatherIcon(p.code, p.day, false)}</span>
            <span class="h">${i === 0 ? 'Now' : hourLabel(p.time, c24)}</span>
            <span class="p">${p.pop >= 20 ? `${p.pop}%` : ''}</span>
          </div>
        </div>`).join('')}
    </div>`;
}

function hourLabel(date, c24) {
  return c24 ? String(date.getHours()).padStart(2, '0') : fmtTime(date, false, false).replace(/\s/g, '').toLowerCase();
}

function renderDaily(data, off, currentTemp) {
  const d = data.daily;
  const isF = settings.units.temperature === 'fahrenheit';
  const toC = (t) => (isF ? (t - 32) * 5 / 9 : t);
  const gmin = Math.min(...d.temperature_2m_min);
  const gmax = Math.max(...d.temperature_2m_max);
  const span = Math.max(gmax - gmin, 1);
  const rows = d.time.slice(0, 7).map((t, i) => {
    const date = at(t, off);
    const name = i === 0 ? 'Today' : new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date);
    const lo = d.temperature_2m_min[i];
    const hi = d.temperature_2m_max[i];
    const left = ((lo - gmin) / span) * 100;
    const width = Math.max(((hi - lo) / span) * 100, 4);
    const pop = d.precipitation_probability_max[i];
    const dot = i === 0 ? `<b style="left:${((Math.min(Math.max(currentTemp, lo), hi) - gmin) / span) * 100}%"></b>` : '';
    return `<div class="day">
      <span class="n">${name}</span>
      <span class="ico">${weatherIcon(d.weather_code[i], 1, false)}</span>
      <span class="pp">${pop >= 20 ? `${pop}%` : ''}</span>
      <span class="lo">${Math.round(lo)}°</span>
      <span class="bar"><i style="left:${left}%;width:${width}%;background:linear-gradient(90deg, ${tempColor(toC(lo))}, ${tempColor(toC(hi))})"></i>${dot}</span>
      <span class="hi">${Math.round(hi)}°</span>
    </div>`;
  });
  $('#wDaily').innerHTML = rows.join('');
  requestAnimationFrame(fitDaily);
}

// Show only the forecast rows that fit completely in the panel (laptop screens vary a lot).
function fitDaily() {
  const box = $('#wDaily');
  const panel = $('#weather');
  box.classList.remove('empty');
  const rows = [...box.children];
  rows.forEach((r) => { r.style.display = ''; });
  const limit = panel.getBoundingClientRect().bottom - parseFloat(getComputedStyle(panel).paddingBottom) + 1;
  let shown = 0;
  rows.forEach((r) => {
    if (r.getBoundingClientRect().bottom > limit) r.style.display = 'none';
    else shown += 1;
  });
  box.classList.toggle('empty', shown < 2);
}
window.addEventListener('resize', () => requestAnimationFrame(fitDaily));
