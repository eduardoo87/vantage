'use strict';
// Weather from Open-Meteo (free, no API key) and location from the public IP.

const UA = { 'User-Agent': 'Vantage-Dashboard/1.0' };

async function getJson(url, ms = 8000) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

let ipCache = null;

async function locateByIp() {
  if (ipCache && Date.now() - ipCache.at < 6 * 3600 * 1000) return ipCache.loc;
  const providers = [
    async () => {
      const j = await getJson('https://ipwho.is/');
      if (!j.success) throw new Error(j.message || 'ipwho.is failed');
      return { lat: j.latitude, lon: j.longitude, label: [j.city, j.country_code].filter(Boolean).join(', ') };
    },
    async () => {
      const j = await getJson('https://ipapi.co/json/');
      if (j.error) throw new Error(j.reason || 'ipapi failed');
      return { lat: j.latitude, lon: j.longitude, label: [j.city, j.country_code].filter(Boolean).join(', ') };
    },
    async () => {
      const j = await getJson('https://get.geojs.io/v1/ip/geo.json');
      return { lat: Number(j.latitude), lon: Number(j.longitude), label: [j.city, j.country_code].filter(Boolean).join(', ') };
    }
  ];
  let lastErr;
  for (const p of providers) {
    try {
      const loc = await p();
      if (Number.isFinite(loc.lat) && Number.isFinite(loc.lon)) {
        ipCache = { at: Date.now(), loc };
        return loc;
      }
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('Could not detect location');
}

async function geocode(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(q)}`);
  return (j.results || []).map((r) => ({
    lat: r.latitude,
    lon: r.longitude,
    label: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '),
    country: r.country
  }));
}

async function forecast(settings) {
  const loc = settings.location.mode === 'manual' && Number.isFinite(settings.location.lat)
    ? { lat: settings.location.lat, lon: settings.location.lon, label: settings.location.label || 'Custom location', source: 'manual' }
    : { ...(await locateByIp()), source: 'auto' };

  const u = settings.units;
  const params = new URLSearchParams({
    latitude: loc.lat,
    longitude: loc.lon,
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index',
    hourly: 'temperature_2m,precipitation_probability,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,uv_index_max',
    timezone: 'auto',
    forecast_days: '7',
    temperature_unit: u.temperature === 'fahrenheit' ? 'fahrenheit' : 'celsius',
    wind_speed_unit: u.wind === 'mph' ? 'mph' : u.wind === 'ms' ? 'ms' : 'kmh'
  });
  const data = await getJson(`https://api.open-meteo.com/v1/forecast?${params}`);

  let aqi = null;
  try {
    const a = await getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.lat}&longitude=${loc.lon}&current=european_aqi,us_aqi`, 5000);
    aqi = a.current ? { eu: a.current.european_aqi, us: a.current.us_aqi } : null;
  } catch { /* optional */ }

  return { location: loc, data, aqi, fetchedAt: Date.now() };
}

module.exports = { forecast, geocode, locateByIp };
