'use strict';
// RSS / Atom news aggregation (BBC by default). Fetched in the main process so CORS
// restrictions on the feeds do not apply.

const { XMLParser } = require('fast-xml-parser');

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: false,
  processEntities: true,
  htmlEntities: true
});

const CATALOG = {
  'bbc-top':      { name: 'BBC News',     group: 'BBC',   color: '#bb1919', url: 'https://feeds.bbci.co.uk/news/rss.xml' },
  'bbc-world':    { name: 'BBC World',    group: 'BBC',   color: '#bb1919', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  'bbc-uk':       { name: 'BBC UK',       group: 'BBC',   color: '#bb1919', url: 'https://feeds.bbci.co.uk/news/uk/rss.xml' },
  'bbc-tech':     { name: 'BBC Tech',     group: 'BBC',   color: '#bb1919', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
  'bbc-business': { name: 'BBC Business', group: 'BBC',   color: '#bb1919', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  'bbc-science':  { name: 'BBC Science',  group: 'BBC',   color: '#bb1919', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml' },
  'bbc-sport':    { name: 'BBC Sport',    group: 'BBC',   color: '#ffd230', url: 'https://feeds.bbci.co.uk/sport/rss.xml' },
  'guardian':     { name: 'The Guardian', group: 'Other', color: '#052962', url: 'https://www.theguardian.com/world/rss' },
  'sky':          { name: 'Sky News',     group: 'Other', color: '#d1001f', url: 'https://feeds.skynews.com/feeds/rss/home.xml' },
  'aljazeera':    { name: 'Al Jazeera',   group: 'Other', color: '#fa9000', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  'npr':          { name: 'NPR',          group: 'Other', color: '#2f6fd6', url: 'https://feeds.npr.org/1001/rss.xml' },
  'ars':          { name: 'Ars Technica', group: 'Other', color: '#ff4e00', url: 'https://feeds.arstechnica.com/arstechnica/index' },
  'verge':        { name: 'The Verge',    group: 'Other', color: '#5200ff', url: 'https://www.theverge.com/rss/index.xml' }
};

const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const text = (v) => {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (typeof v === 'object') return text(v['#text'] ?? v['__cdata'] ?? '');
  return '';
};
const stripHtml = (s) => String(s || '')
  .replace(/<script[\s\S]*?<\/script>/gi, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ')
  .trim();

function upscale(url) {
  if (!url) return url;
  // BBC thumbnails come at 240px; the same CDN serves larger renditions.
  return url
    .replace(/(ichef\.bbci\.co\.uk\/(?:ace\/standard|news|ace\/ws))\/\d+\//, '$1/976/')
    .replace(/^http:\/\//, 'https://');
}

function pickImage(item) {
  const candidates = [];
  for (const key of ['media:content', 'media:thumbnail']) {
    for (const m of arr(item[key])) {
      if (m && m['@_url'] && (!m['@_medium'] || m['@_medium'] === 'image') && !/video|audio/.test(m['@_type'] || '')) {
        candidates.push({ url: m['@_url'], w: Number(m['@_width']) || 0 });
      }
    }
  }
  for (const g of arr(item['media:group'])) {
    for (const m of arr(g['media:content'])) if (m && m['@_url']) candidates.push({ url: m['@_url'], w: Number(m['@_width']) || 0 });
  }
  for (const e of arr(item.enclosure)) {
    if (e && e['@_url'] && /^image\//.test(e['@_type'] || 'image/')) candidates.push({ url: e['@_url'], w: 0 });
  }
  if (!candidates.length) {
    const html = text(item['content:encoded']) || text(item.description) || text(item.content) || text(item.summary);
    const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (m) candidates.push({ url: m[1], w: 0 });
  }
  candidates.sort((a, b) => b.w - a.w);
  return candidates.length ? upscale(candidates[0].url) : '';
}

function parseFeed(xml, src) {
  const doc = parser.parse(xml);
  const items = [];
  if (doc.rss || doc['rdf:RDF']) {
    const channel = doc.rss ? doc.rss.channel : doc['rdf:RDF'];
    const list = arr(doc.rss ? channel.item : doc['rdf:RDF'].item);
    for (const it of list) {
      items.push({
        title: stripHtml(text(it.title)),
        summary: stripHtml(text(it.description)).slice(0, 400),
        link: text(it.link) || text(it.guid),
        image: pickImage(it),
        published: Date.parse(text(it.pubDate) || text(it['dc:date'])) || 0
      });
    }
  } else if (doc.feed) {
    for (const it of arr(doc.feed.entry)) {
      const links = arr(it.link);
      const alt = links.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') || links[0] || {};
      items.push({
        title: stripHtml(text(it.title)),
        summary: stripHtml(text(it.summary) || text(it.content)).slice(0, 400),
        link: alt['@_href'] || '',
        image: pickImage(it),
        published: Date.parse(text(it.updated) || text(it.published)) || 0
      });
    }
  }
  return items
    .filter((i) => i.title && /^https?:\/\//i.test(i.link))
    .map((i) => ({ ...i, source: src.name, color: src.color, id: i.link }));
}

let cache = { key: '', at: 0, items: [], errors: [] };

async function fetchAll(newsSettings, force = false) {
  const sources = [];
  for (const id of newsSettings.sources || []) if (CATALOG[id]) sources.push(CATALOG[id]);
  for (const url of newsSettings.customFeeds || []) {
    let host = url;
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* keep */ }
    sources.push({ name: host, color: '#64748b', url });
  }
  const key = sources.map((s) => s.url).join('|');
  if (!force && cache.key === key && Date.now() - cache.at < 5 * 60 * 1000) return cache;

  const errors = [];
  const results = await Promise.all(sources.map(async (src) => {
    try {
      const res = await fetch(src.url, {
        headers: { 'User-Agent': 'Vantage/1.0 (+RSS reader)', Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
        signal: AbortSignal.timeout(10000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseFeed(await res.text(), src);
    } catch (e) {
      errors.push(`${src.name}: ${e.message}`);
      return [];
    }
  }));

  const seen = new Set();
  const items = results.flat()
    .sort((a, b) => b.published - a.published)
    .filter((i) => {
      const k = i.title.toLowerCase();
      if (seen.has(k) || seen.has(i.link)) return false;
      seen.add(k); seen.add(i.link);
      return true;
    })
    .slice(0, 80);

  cache = { key, at: Date.now(), items, errors };
  return cache;
}

function catalog() {
  return Object.entries(CATALOG).map(([id, s]) => ({ id, name: s.name, group: s.group }));
}

module.exports = { fetchAll, catalog };
