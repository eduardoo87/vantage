'use strict';
// Internet radio from the community Radio Browser directory (radio-browser.info): ~50,000
// stations by country, free, no account. Playback goes through a tiny relay on 127.0.0.1:
//   * many stations are plain http://, which the dashboard page may not load directly;
//   * the relay asks for ICY metadata and passes the "now playing" title to the UI.
// The relay only serves streams the app registered, under a random per-run secret path.

const http = require('http');
const crypto = require('crypto');
const { net } = require('electron');

const UA = 'Vantage/1.1 (home dashboard; radio-browser client)';
const FALLBACK_HOSTS = ['de1.api.radio-browser.info', 'nl1.api.radio-browser.info', 'at1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info'];

let hosts = null;
let countriesCache = null;

async function getJson(url, ms = 12000) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function api(pathAndQuery) {
  if (!hosts) {
    try {
      const list = await getJson('https://all.api.radio-browser.info/json/servers', 6000);
      hosts = [...new Set(list.map((s) => s.name))].filter((h) => /\.api\.radio-browser\.info$/.test(h));
      hosts.sort(() => Math.random() - 0.5);
    } catch { hosts = []; }
    for (const h of FALLBACK_HOSTS) if (!hosts.includes(h)) hosts.push(h);
  }
  let last;
  for (const h of hosts.slice(0, 4)) {
    try { return await getJson(`https://${h}${pathAndQuery}`); } catch (e) { last = e; hosts.push(hosts.splice(hosts.indexOf(h), 1)[0]); }
  }
  throw new Error(`Radio directory unreachable (${last ? last.message : 'no server'})`);
}

function mapStation(s) {
  return {
    id: s.stationuuid,
    name: String(s.name || '').trim() || 'Unnamed station',
    url: s.url_resolved || s.url,
    favicon: /^https:\/\//.test(s.favicon || '') ? s.favicon : '',
    homepage: s.homepage || '',
    country: s.country || '',
    cc: s.countrycode || '',
    tags: String(s.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 4),
    codec: s.codec || '',
    bitrate: Number(s.bitrate) || 0,
    votes: Number(s.votes) || 0
  };
}

async function countries() {
  if (countriesCache && Date.now() - countriesCache.at < 24 * 3600 * 1000) return countriesCache.list;
  const list = (await api('/json/countries?hidebroken=true'))
    .filter((c) => c.iso_3166_1 && c.stationcount > 0)
    .map((c) => ({ code: c.iso_3166_1.toUpperCase(), name: c.name, count: c.stationcount }));
  // Merge duplicates (the directory has a few spellings per code); keep the biggest.
  const by = new Map();
  for (const c of list) { const o = by.get(c.code); if (!o || c.count > o.count) by.set(c.code, { ...c, count: (o ? o.count : 0) + c.count }); }
  const out = [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  countriesCache = { at: Date.now(), list: out };
  return out;
}

// Popular stations in a country, optionally filtered by name or genre. HLS-only streams are
// left out because the player can't play them.
async function stations({ country = '', query = '', offset = 0, limit = 60 } = {}) {
  const q = new URLSearchParams({ hidebroken: 'true', order: 'clickcount', reverse: 'true', limit: String(limit), offset: String(offset) });
  if (country) q.set('countrycode', country);
  const term = String(query || '').trim();
  let list;
  if (term) {
    // Name match first, then tag (genre) match, merged.
    const [byName, byTag] = await Promise.all([
      api(`/json/stations/search?${new URLSearchParams({ ...Object.fromEntries(q), name: term })}`),
      api(`/json/stations/search?${new URLSearchParams({ ...Object.fromEntries(q), tag: term.toLowerCase() })}`).catch(() => [])
    ]);
    const seen = new Set();
    list = [...byName, ...byTag].filter((s) => (seen.has(s.stationuuid) ? false : seen.add(s.stationuuid)));
  } else {
    list = await api(`/json/stations/search?${q}`);
  }
  return list.filter((s) => !s.hls && (s.url_resolved || s.url)).map(mapStation);
}

// Tell the directory a station was played (its popularity ranking). Fire and forget.
function click(id) {
  if (/^[0-9a-f-]{36}$/i.test(id)) api(`/json/url/${id}`).catch(() => {});
}

// ---------- local relay ----------
class RadioRelay {
  constructor(send) {
    this.send = send;
    this.secret = crypto.randomBytes(16).toString('hex');
    this.streams = new Map();   // token -> { url, name }
    this.server = null;
    this.port = 0;
    this.active = null;         // current upstream request
  }

  async start() {
    if (this.server) return;
    this.server = http.createServer((req, res) => this.handle(req, res));
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => { this.port = this.server.address().port; resolve(); });
    });
  }

  async register(station) {
    await this.start();
    const url = String(station.url || '');
    if (!/^https?:\/\//i.test(url)) throw new Error('This station has no playable address');
    const token = crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);
    this.streams.set(token, { url, name: station.name });
    click(station.id);
    return `http://127.0.0.1:${this.port}/${this.secret}/${token}?t=${Date.now()}`;
  }

  stop() {
    if (this.active) { try { this.active.abort(); } catch { /* ignore */ } this.active = null; }
  }

  handle(req, res) {
    const m = /^\/([0-9a-f]{32})\/([0-9a-f]{16})/.exec(req.url || '');
    const entry = m && m[1] === this.secret ? this.streams.get(m[2]) : null;
    if (!entry) { res.writeHead(404); res.end(); return; }

    this.stop(); // one station at a time
    const up = net.request({ url: entry.url, redirect: 'follow' });
    this.active = up;
    up.setHeader('User-Agent', UA);
    up.setHeader('Icy-MetaData', '1');
    let aborted = false;
    const abort = () => { if (aborted) return; aborted = true; try { up.abort(); } catch { /* ignore */ } };
    req.on('close', abort);
    res.on('close', abort);

    up.on('response', (r) => {
      if (r.statusCode >= 400) {
        res.writeHead(502); res.end();
        this.send('radio:meta', { error: `Station answered ${r.statusCode}` });
        abort();
        return;
      }
      const h = (k) => { const v = r.headers[k]; return Array.isArray(v) ? v[0] : v; };
      const type = h('content-type') || 'audio/mpeg';
      if (/mpegurl|text\/html/i.test(type)) {
        res.writeHead(415); res.end();
        this.send('radio:meta', { error: 'This station uses a format Vantage cannot play' });
        abort();
        return;
      }
      res.writeHead(200, { 'Content-Type': type.split(';')[0], 'Cache-Control': 'no-store' });
      const metaint = parseInt(h('icy-metaint'), 10) || 0;
      const name = h('icy-name');
      this.send('radio:meta', { station: name || entry.name, bitrate: Number(h('icy-br')) || 0 });
      if (!metaint) { r.on('data', (c) => res.write(c)); r.on('end', () => res.end()); return; }

      // Strip ICY metadata blocks out of the audio and report StreamTitle changes.
      let left = metaint;       // audio bytes until the next metadata block
      let metaLen = -1;         // -1: expecting the length byte
      let meta = [];
      let lastTitle = null;
      r.on('data', (chunk) => {
        let i = 0;
        while (i < chunk.length) {
          if (left > 0) {
            const n = Math.min(left, chunk.length - i);
            res.write(chunk.subarray(i, i + n));
            left -= n; i += n;
          } else if (metaLen === -1) {
            metaLen = chunk[i] * 16; i += 1; meta = [];
            if (metaLen === 0) { metaLen = -1; left = metaint; }
          } else {
            const have = meta.reduce((a, b) => a + b.length, 0);
            const n = Math.min(metaLen - have, chunk.length - i);
            meta.push(chunk.subarray(i, i + n)); i += n;
            if (have + n === metaLen) {
              const text = Buffer.concat(meta).toString('utf8').replace(/\0+$/, '');
              const t = /StreamTitle='([^']*)'/.exec(text);
              const title = t ? t[1].trim() : '';
              if (title !== lastTitle) { lastTitle = title; this.send('radio:meta', { title }); }
              metaLen = -1; left = metaint;
            }
          }
        }
      });
      r.on('end', () => res.end());
    });
    up.on('error', (e) => {
      if (aborted) return;
      if (!res.headersSent) { res.writeHead(502); res.end(); } else res.end();
      this.send('radio:meta', { error: `Station unreachable (${e.message})` });
    });
    up.end();
  }
}

module.exports = { countries, stations, click, RadioRelay };
