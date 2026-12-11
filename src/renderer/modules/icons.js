// UI icons (stroke style) and animated weather icons.

const s = (body, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;

export const icon = {
  gear: s('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
  camera: s('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>'),
  maximize: s('<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>'),
  minimize: s('<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>'),
  fill: s('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'),
  fit: s('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>'),
  play: s('<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" fill="currentColor" stroke="none"/>'),
  pause: s('<rect x="6" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none"/>'),
  next: s('<path d="M5 5.5v13a1 1 0 0 0 1.55.83l9.5-6.5a1 1 0 0 0 0-1.66l-9.5-6.5A1 1 0 0 0 5 5.5z" fill="currentColor" stroke="none"/><path d="M19 5v14"/>'),
  prev: s('<path d="M19 18.5v-13a1 1 0 0 0-1.55-.83l-9.5 6.5a1 1 0 0 0 0 1.66l9.5 6.5A1 1 0 0 0 19 18.5z" fill="currentColor" stroke="none"/><path d="M5 19V5"/>'),
  music: s('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
  pin: s('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'),
  x: s('<path d="M18 6 6 18M6 6l12 12"/>'),
  chevron: s('<path d="m9 18 6-6-6-6"/>', 'stroke-width="2.6"'),
  home: s('<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>'),
  refresh: s('<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'),
  loader: s('<path d="M21 12a9 9 0 1 1-6.22-8.56"/>'),
  wifiOff: s('<path d="M12 20h.01M8.5 16.43a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M16.85 11.25a10 10 0 0 1 2.22 1.68M5 13a10 10 0 0 1 5.24-2.76M2 2l20 20"/>'),
  lock: s('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  alert: s('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>'),
  droplet: s('<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>'),
  wind: s('<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2"/>'),
  sun: s('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'),
  umbrella: s('<path d="M22 12a10 10 0 0 0-20 0Z"/><path d="M12 12v8a2 2 0 0 0 4 0M12 2v1"/>'),
  thermo: s('<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>'),
  leaf: s('<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>'),
  arrow: s('<path d="M12 2 19 21 12 17 5 21Z" fill="currentColor" stroke="none"/>'),
  gauge: s('<path d="m12 14 4-4M3.34 19a10 10 0 1 1 17.32 0"/>'),
  external: s('<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
  shuffle: s('<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>'),
  repeat: s('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'),
  muted: s('<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6a1.4 1.4 0 0 1-1 .4H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M22 9l-6 6M16 9l6 6"/>'),
  volume: s('<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6a1.4 1.4 0 0 1-1 .4H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16 9a5 5 0 0 1 0 6M19.4 18.4a9 9 0 0 0 0-12.8"/>'),
  plug: s('<path d="M12 22v-5"/><path d="M9 8V2M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z"/>'),
  battery: s('<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2"/>'),
  download: s('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
  radio: s('<path d="M4.9 19.1a10 10 0 0 1 0-14.2M7.8 16.2a6 6 0 0 1 0-8.4"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M19.1 4.9a10 10 0 0 1 0 14.2"/>'),
  star: s('<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/>'),
  starOn: s('<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill="currentColor"/>'),
  search: s('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  tablet: s('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M12 18h.01"/>'),
  laptop: s('<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>'),
  phone: s('<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>'),
  speaker: s('<rect x="4" y="2" width="16" height="20" rx="2"/><circle cx="12" cy="14" r="4"/><path d="M12 6h.01"/>'),
  spotify: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#1ed760"/><g fill="none" stroke="#05060b" stroke-linecap="round"><path d="M6.2 9.3c3.9-1.2 8.3-.9 11.6 1.1" stroke-width="1.9"/><path d="M6.9 12.5c3.2-.9 6.6-.6 9.3 1" stroke-width="1.6"/><path d="M7.6 15.5c2.6-.7 5.2-.5 7.4.8" stroke-width="1.3"/></g></svg>',
  ytm: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#ff0033"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M10.2 9.2v5.6l4.6-2.8z" fill="#fff"/></svg>'
};

// ---------------- weather ----------------
// WMO weather interpretation codes -> label + icon kind.
export function wmo(code) {
  const c = Number(code);
  if (c === 0) return { label: 'Clear sky', kind: 'clear' };
  if (c === 1) return { label: 'Mainly clear', kind: 'mostly' };
  if (c === 2) return { label: 'Partly cloudy', kind: 'partly' };
  if (c === 3) return { label: 'Overcast', kind: 'overcast' };
  if (c === 45 || c === 48) return { label: 'Fog', kind: 'fog' };
  if (c >= 51 && c <= 55) return { label: 'Drizzle', kind: 'drizzle' };
  if (c === 56 || c === 57) return { label: 'Freezing drizzle', kind: 'sleet' };
  if (c === 61) return { label: 'Light rain', kind: 'rain' };
  if (c === 63) return { label: 'Rain', kind: 'rain' };
  if (c === 65) return { label: 'Heavy rain', kind: 'rain' };
  if (c === 66 || c === 67) return { label: 'Freezing rain', kind: 'sleet' };
  if (c === 71) return { label: 'Light snow', kind: 'snow' };
  if (c === 73) return { label: 'Snow', kind: 'snow' };
  if (c === 75) return { label: 'Heavy snow', kind: 'snow' };
  if (c === 77) return { label: 'Snow grains', kind: 'snow' };
  if (c >= 80 && c <= 82) return { label: c === 82 ? 'Violent showers' : 'Rain showers', kind: 'showers' };
  if (c === 85 || c === 86) return { label: 'Snow showers', kind: 'snow' };
  if (c === 95) return { label: 'Thunderstorm', kind: 'thunder' };
  if (c === 96 || c === 99) return { label: 'Thunderstorm, hail', kind: 'thunder' };
  return { label: '—', kind: 'partly' };
}

export const WEATHER_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <radialGradient id="wiSun" cx="40%" cy="38%" r="70%"><stop offset="0" stop-color="#fff3b0"/><stop offset=".45" stop-color="#ffcc4d"/><stop offset="1" stop-color="#ff9a3c"/></radialGradient>
  <linearGradient id="wiMoon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fdfcf0"/><stop offset="1" stop-color="#c9cfe8"/></linearGradient>
  <linearGradient id="wiCloud" x1="0" y1="16" x2="0" y2="48" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfd8ec"/></linearGradient>
  <linearGradient id="wiCloudDark" x1="0" y1="16" x2="0" y2="48" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#b9c3da"/><stop offset="1" stop-color="#7a86a3"/></linearGradient>
  <linearGradient id="wiBolt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1a1"/><stop offset="1" stop-color="#ffb800"/></linearGradient>
</defs></svg>`;

function sun(cx, cy, r) {
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const x1 = cx + Math.cos(a) * (r + 4), y1 = cy + Math.sin(a) * (r + 4);
    const x2 = cx + Math.cos(a) * (r + 9), y2 = cy + Math.sin(a) * (r + 9);
    rays += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }
  return `<g class="wi-sun"><g class="wi-rays" stroke="#ffc54d" stroke-width="2.6" stroke-linecap="round" style="transform-origin:${cx}px ${cy}px">${rays}</g><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#wiSun)"/></g>`;
}

function moon(cx, cy, r, stars = true) {
  const st = stars
    ? `<g fill="#fff"><circle class="wi-star" cx="${cx + r + 8}" cy="${cy - r + 2}" r="1.3"/><circle class="wi-star s2" cx="${cx + r + 2}" cy="${cy + r + 4}" r="1"/><circle class="wi-star s3" cx="${cx - r - 4}" cy="${cy - r - 2}" r="1.1"/></g>`
    : '';
  return `<g class="wi-moon">${st}<path d="M${cx + r * 0.25} ${cy - r} a${r} ${r} 0 1 0 ${r * 0.75} ${r * 1.55} a${r * 0.82} ${r * 0.82} 0 0 1 -${r * 0.75} -${r * 1.55}z" fill="url(#wiMoon)"/></g>`;
}

function cloud(dx, dy, sc, dark = false) {
  const f = dark ? 'url(#wiCloudDark)' : 'url(#wiCloud)';
  return `<g transform="translate(${dx} ${dy}) scale(${sc})"><g class="wi-cloud${dark ? ' back' : ''}" fill="${f}">
    <circle cx="23" cy="34" r="9"/><circle cx="34" cy="28" r="12.5"/><circle cx="44" cy="35" r="8"/><rect x="14" y="33" width="38" height="13" rx="6.5"/></g></g>`;
}

function drops(color = '#6cc7ff', n = 3) {
  const xs = n === 3 ? [24, 32, 40] : [22, 28, 34, 40];
  return xs.map((x, i) => `<line class="wi-drop d${i}" x1="${x}" y1="50" x2="${x - 2}" y2="56" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>`).join('');
}

function flakes() {
  return [24, 32, 40].map((x, i) => `<circle class="wi-flake d${i}" cx="${x}" cy="52" r="2.2" fill="#eaf4ff"/>`).join('');
}

export function weatherIcon(code, isDay = true, animated = true) {
  const { kind } = wmo(code);
  const day = Boolean(Number(isDay));
  const celestial = (cx, cy, r) => (day ? sun(cx, cy, r) : moon(cx, cy, r, false));
  let body = '';
  switch (kind) {
    case 'clear': body = day ? sun(32, 32, 12) : moon(30, 32, 13); break;
    case 'mostly': body = celestial(26, 24, 11) + cloud(10, 12, 0.75); break;
    case 'partly': body = celestial(22, 22, 9) + cloud(4, 6, 0.95); break;
    case 'overcast': body = cloud(-6, -6, 0.85, true) + cloud(4, 4, 0.95); break;
    case 'fog': body = cloud(0, -4, 0.95) + `<g class="wi-fog" stroke="#c9d3ea" stroke-width="2.6" stroke-linecap="round"><line x1="14" y1="50" x2="46" y2="50"/><line class="f2" x1="20" y1="56" x2="52" y2="56"/></g>`; break;
    case 'drizzle': body = cloud(0, -6, 0.95, true) + drops('#8fd6ff'); break;
    case 'rain': body = cloud(0, -6, 0.95, true) + drops('#59b8ff', 4); break;
    case 'sleet': body = cloud(0, -6, 0.95, true) + drops('#cfe8ff'); break;
    case 'showers': body = celestial(22, 20, 8) + cloud(2, -2, 0.95, true) + drops('#59b8ff'); break;
    case 'snow': body = cloud(0, -6, 0.95) + flakes(); break;
    case 'thunder': body = cloud(0, -8, 0.95, true) + `<path class="wi-bolt" d="M34 38 27 50h6l-3 10 10-14h-6l3-8z" fill="url(#wiBolt)"/>` + drops('#59b8ff', 4).split('</line>').join('').replace(/<line class="wi-drop d1"[^>]*>|<line class="wi-drop d2"[^>]*>/g, ''); break;
    default: body = cloud(0, 0, 1);
  }
  return `<svg viewBox="0 0 64 64" class="wi${animated ? ' anim' : ''}">${body}</svg>`;
}
