import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { demoTrips } from './demoData';

/**
 * Kleine proxy voor de NS Reisinformatie API (v3 trips).
 *
 *   GET /api/trips?fromStation=AMR&toStation=LEDN&dateTime=<RFC3339>&searchForArrival=true
 *
 * De API-sleutel staat alleen op de server (uit .env) en gaat mee in de
 * header Ocp-Apim-Subscription-Key. De browser ziet hem nooit.
 */
export const NS_TRIPS_URL = 'https://gateway.apiportal.ns.nl/reisinformatie-api/api/v3/trips';

const CACHE_TTL_MS = 30_000;
const TIMEOUT_MS = 10_000;

export interface ProxyOptions {
  apiKey: string;
  demo: boolean;
  fetchImpl?: typeof fetch;
}

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;

export function createTripsHandler(opts: ProxyOptions): Middleware {
  const cache = new Map<string, { at: number; status: number; body: string }>();
  const doFetch = opts.fetchImpl ?? fetch;

  return async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/api/trips') return next();
    if (req.method !== 'GET') return send(res, 405, { error: 'Alleen GET is toegestaan.' });

    const q = validate(url.searchParams);
    if ('error' in q) return send(res, 400, { error: q.error });

    if (opts.demo) {
      return send(res, 200, { trips: demoTrips(q.fromStation, q.toStation, q.dateTime), demo: true });
    }
    if (!opts.apiKey) {
      return send(res, 500, {
        error: 'Er is geen NS API-sleutel ingesteld. Zet NS_API_KEY in het bestand .env en herstart de server (of start met npm run demo).',
      });
    }

    const upstream = new URL(NS_TRIPS_URL);
    upstream.searchParams.set('fromStation', q.fromStation);
    upstream.searchParams.set('toStation', q.toStation);
    upstream.searchParams.set('dateTime', q.dateTime);
    upstream.searchParams.set('searchForArrival', String(q.searchForArrival));
    upstream.searchParams.set('lang', 'nl');
    const key = upstream.toString();

    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return sendRaw(res, hit.status, hit.body);

    try {
      const r = await doFetch(key, {
        headers: { 'Ocp-Apim-Subscription-Key': opts.apiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await r.text();
      if (!r.ok) {
        return send(res, r.status === 404 ? 404 : 502, { error: upstreamMessage(r.status, text) });
      }
      // Alleen de reisadviezen doorgeven; de rest van het antwoord is niet nodig.
      let trips: unknown = [];
      try {
        trips = (JSON.parse(text) as { trips?: unknown }).trips ?? [];
      } catch {
        return send(res, 502, { error: 'De NS API gaf een onleesbaar antwoord.' });
      }
      const body = JSON.stringify({ trips });
      cache.set(key, { at: Date.now(), status: 200, body });
      return sendRaw(res, 200, body);
    } catch (e) {
      const timeout = (e as Error).name === 'TimeoutError';
      return send(res, 504, {
        error: timeout ? 'De NS API reageert niet (time-out).' : 'De NS API is niet bereikbaar vanaf de server.',
      });
    }
  };
}

interface Query {
  fromStation: string;
  toStation: string;
  dateTime: string;
  searchForArrival: boolean;
}

export function validate(p: URLSearchParams): Query | { error: string } {
  const station = /^[A-Za-z0-9]{2,8}$/;
  const fromStation = p.get('fromStation') ?? '';
  const toStation = p.get('toStation') ?? '';
  const dateTime = p.get('dateTime') ?? '';
  if (!station.test(fromStation)) return { error: 'Ongeldig vertrekstation.' };
  if (!station.test(toStation)) return { error: 'Ongeldig eindstation.' };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:?\d{2}|Z)$/.test(dateTime) || Number.isNaN(Date.parse(dateTime))) {
    return { error: 'Ongeldige datum/tijd.' };
  }
  return {
    fromStation: fromStation.toUpperCase(),
    toStation: toStation.toUpperCase(),
    dateTime,
    searchForArrival: p.get('searchForArrival') === 'true',
  };
}

function upstreamMessage(status: number, text: string): string {
  if (status === 401 || status === 403) return 'De NS API weigert de API-sleutel. Controleer NS_API_KEY in .env.';
  if (status === 429) return 'Te veel verzoeken aan de NS API. Probeer het over een minuut opnieuw.';
  if (status === 400 || status === 404) {
    // NS geeft bij een onbekend station een foutmelding met uitleg terug.
    const detail = /"message"\s*:\s*"([^"]+)"/.exec(text)?.[1];
    return `De NS API kon deze reis niet plannen${detail ? `: ${detail}` : '. Controleer de stationscodes.'}`;
  }
  return `De NS API gaf een fout (HTTP ${status}).`;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  sendRaw(res, status, JSON.stringify(body));
}

function sendRaw(res: ServerResponse, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

/** Vite-plugin: hangt de proxy in zowel de dev-server als de preview-server. */
export function nsProxyPlugin(opts: ProxyOptions): Plugin {
  const handler = createTripsHandler(opts);
  return {
    name: 'ns-proxy',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
