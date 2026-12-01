import type { Connection, TripsResponse } from './types';
import { mergeTrips } from './trips';
import { queryArrivalTimes, type PlanInput } from './plan';
import { toAmsterdamIso } from './time';

export type FetchErrorKind = 'offline' | 'api';

export class FetchError extends Error {
  constructor(public kind: FetchErrorKind, message: string) {
    super(message);
  }
}

export interface FetchResult {
  connections: Connection[];
  fetchedAt: number;
  demo: boolean;
}

/**
 * Haalt reisadviezen op via de eigen proxy (/api/trips). De proxy voegt de
 * API-sleutel toe; de frontend kent die sleutel nooit.
 */
export async function fetchConnections(
  from: string,
  to: string,
  plan: PlanInput,
  signal?: AbortSignal,
): Promise<FetchResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new FetchError('offline', 'Geen internetverbinding.');
  }
  const times = queryArrivalTimes(plan);
  const responses = await Promise.all(times.map((t) => fetchTrips(from, to, t, signal)));
  return {
    connections: mergeTrips(responses.map((r) => r.trips ?? [])),
    fetchedAt: Date.now(),
    demo: responses.some((r) => r.demo),
  };
}

async function fetchTrips(from: string, to: string, arrival: number, signal?: AbortSignal): Promise<TripsResponse> {
  const params = new URLSearchParams({
    fromStation: from,
    toStation: to,
    dateTime: toAmsterdamIso(arrival),
    searchForArrival: 'true',
  });
  let res: Response;
  try {
    res = await fetch(`/api/trips?${params}`, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new FetchError('offline', 'Geen verbinding met de server.');
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* geen JSON */
  }
  if (!res.ok) {
    const msg = (body as { error?: string } | null)?.error ?? `Onverwachte fout (HTTP ${res.status}).`;
    throw new FetchError('api', msg);
  }
  return body as TripsResponse;
}

// ---- Laatst bekende gegevens (voor gebruik zonder verbinding) ----

const CACHE_KEY = 'treinplanner:laatste';

interface CacheEntry extends FetchResult {
  queryKey: string;
}

export function saveLastResult(queryKey: string, r: FetchResult): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...r, queryKey } satisfies CacheEntry));
  } catch {
    /* negeren */
  }
}

export function loadLastResult(queryKey: string): FetchResult | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    return entry.queryKey === queryKey ? entry : null;
  } catch {
    return null;
  }
}
