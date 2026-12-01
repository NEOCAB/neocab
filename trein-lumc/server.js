// Kleine server zonder afhankelijkheden: serveert de app en stuurt verzoeken door naar
// de NS Reisinformatie API, zodat de API-sleutel niet in de browser hoeft en CORS geen rol speelt.
//
//   NS_API_KEY=... node server.js          (poort via PORT, standaard 8080)
//   DEMO=1 node server.js                  (fictieve data, geen sleutel nodig)

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoTrips, DEMO_STATIONS } from './demo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 8080;
const NS_BASE = process.env.NS_BASE_URL || 'https://gateway.apiportal.ns.nl/reisinformatie-api/api';
const SERVER_KEY = process.env.NS_API_KEY || '';
const DEMO_ALWAYS = process.env.DEMO === '1';
const CACHE_MS = 30_000;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

const cache = new Map(); // url -> { at, status, body }

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function nsGet(path, params, key) {
  const url = `${NS_BASE}${path}?${new URLSearchParams(params)}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const r = await fetch(url, {
      headers: { 'Ocp-Apim-Subscription-Key': key, Accept: 'application/json' },
      signal: ctrl.signal,
    });
    const body = await r.text();
    const out = { at: Date.now(), status: r.status, body };
    if (r.ok) cache.set(url, out);
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return out;
  } finally {
    clearTimeout(timer);
  }
}

function apiError(res, status, code, message) {
  send(res, status, { error: { code, message } });
}

async function handleApi(req, res, url) {
  const demo = DEMO_ALWAYS || url.searchParams.get('demo') === '1';
  const key = SERVER_KEY || String(req.headers['x-ns-key'] || '').trim();

  if (url.pathname === '/api/config') {
    return send(res, 200, { serverKey: !!SERVER_KEY, demo: DEMO_ALWAYS });
  }

  if (url.pathname === '/api/trips') {
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const dateTime = url.searchParams.get('dateTime');
    const arrival = url.searchParams.get('arrival') !== 'false';
    if (!from || !to || !dateTime) return apiError(res, 400, 'bad_request', 'from, to en dateTime zijn verplicht');
    if (demo) {
      return send(res, 200, demoTrips({
        dateTime, searchForArrival: arrival,
        fromName: url.searchParams.get('fromName') || from,
        toName: url.searchParams.get('toName') || to,
      }));
    }
    if (!key) return apiError(res, 401, 'no_key', 'Geen NS API-sleutel ingesteld');
    try {
      const r = await nsGet('/v3/trips', {
        fromStation: from, toStation: to, dateTime,
        searchForArrival: String(arrival), lang: 'nl',
      }, key);
      if (r.status === 401 || r.status === 403) return apiError(res, r.status, 'bad_key', 'De NS API weigert de sleutel');
      if (r.status === 429) return apiError(res, 429, 'rate_limit', 'Te veel verzoeken aan de NS API');
      if (r.status >= 400) return apiError(res, 502, 'ns_error', `NS API gaf status ${r.status}`);
      return send(res, 200, r.body);
    } catch (e) {
      return apiError(res, 504, 'ns_unreachable', 'NS API niet bereikbaar');
    }
  }

  if (url.pathname === '/api/stations') {
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2) return send(res, 200, { stations: [] });
    if (demo || !key) {
      const ql = q.toLowerCase();
      return send(res, 200, {
        stations: DEMO_STATIONS.filter(([c, n]) => n.toLowerCase().includes(ql) || c.toLowerCase() === ql)
          .map(([code, name]) => ({ code, name })),
      });
    }
    try {
      const r = await nsGet('/v2/stations', { q, countryCodes: 'nl', limit: '10' }, key);
      if (r.status >= 400) return apiError(res, 502, 'ns_error', `NS API gaf status ${r.status}`);
      const json = JSON.parse(r.body);
      const list = (json.payload ?? []).map((s) => ({
        code: s.code ?? s.id?.code,
        name: s.namen?.lang ?? s.names?.long ?? s.name,
      })).filter((s) => s.code && s.name);
      return send(res, 200, { stations: list });
    } catch {
      return apiError(res, 504, 'ns_unreachable', 'NS API niet bereikbaar');
    }
  }

  return apiError(res, 404, 'not_found', 'Onbekend pad');
}

async function handleStatic(res, pathname) {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  let file = join(ROOT, rel || 'index.html');
  if (!file.startsWith(ROOT)) return send(res, 403, 'Verboden', 'text/plain');
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    send(res, 404, 'Niet gevonden', 'text/plain; charset=utf-8');
  }
}

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') return send(res, 405, 'Methode niet toegestaan', 'text/plain');
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
  return handleStatic(res, url.pathname);
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => {
    const mode = DEMO_ALWAYS ? 'demomodus' : SERVER_KEY ? 'met NS-sleutel' : 'zonder sleutel (stel er een in via de app of NS_API_KEY)';
    console.log(`Trein naar LUMC draait op http://localhost:${PORT} — ${mode}`);
  });
}
