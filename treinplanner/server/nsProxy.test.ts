import { describe, expect, it, vi } from 'vitest';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createTripsHandler, validate } from './nsProxy';

function call(handler: ReturnType<typeof createTripsHandler>, url: string) {
  return new Promise<{ status: number; body: any }>((resolve) => {
    const res = {
      statusCode: 0,
      setHeader() {},
      end(body: string) {
        resolve({ status: res.statusCode, body: JSON.parse(body) });
      },
    } as unknown as ServerResponse;
    handler({ url, method: 'GET' } as IncomingMessage, res, () => resolve({ status: -1, body: null }));
  });
}

const ok = '/api/trips?fromStation=AMR&toStation=LEDN&dateTime=2026-12-02T07:40:00%2B01:00&searchForArrival=true';

describe('NS-proxy', () => {
  it('stuurt de sleutel alleen in de header naar NS en geeft trips door', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ trips: [{ legs: [] }], other: 1 })));
    const h = createTripsHandler({ apiKey: 'geheim', demo: false, fetchImpl: fetchImpl as unknown as typeof fetch });
    const r = await call(h, ok);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ trips: [{ legs: [] }] });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/reisinformatie-api/api/v3/trips?');
    expect(url).toContain('searchForArrival=true');
    expect(url).not.toContain('geheim');
    expect((init.headers as Record<string, string>)['Ocp-Apim-Subscription-Key']).toBe('geheim');
  });

  it('geeft een duidelijke melding zonder sleutel of bij een geweigerde sleutel', async () => {
    expect((await call(createTripsHandler({ apiKey: '', demo: false }), ok)).body.error).toMatch(/NS_API_KEY/);
    const denied = vi.fn(async () => new Response('{}', { status: 401 }));
    const r = await call(createTripsHandler({ apiKey: 'x', demo: false, fetchImpl: denied as unknown as typeof fetch }), ok);
    expect(r.status).toBe(502);
    expect(r.body.error).toMatch(/weigert/);
  });

  it('valideert de invoer', () => {
    expect(validate(new URLSearchParams('fromStation=A;B&toStation=LEDN&dateTime=x'))).toHaveProperty('error');
    expect(validate(new URLSearchParams('fromStation=AMR&toStation=LEDN&dateTime=2026-12-02T07:40:00%2B01:00'))).not.toHaveProperty('error');
  });

  it('levert demogegevens in demomodus', async () => {
    const r = await call(createTripsHandler({ apiKey: '', demo: true }), ok);
    expect(r.body.demo).toBe(true);
    expect(r.body.trips.length).toBeGreaterThan(0);
  });

  it('laat andere paden door', async () => {
    const r = await call(createTripsHandler({ apiKey: '', demo: true }), '/index.html');
    expect(r.status).toBe(-1);
  });
});

describe('demogegevens', () => {
  it('geven dezelfde trein in overlappende antwoorden hetzelfde id', async () => {
    const { demoTrips } = await import('./demoData');
    const { mergeTrips } = await import('../src/lib/trips');
    const a = demoTrips('AMR', 'LEDN', '2026-12-02T07:40:00+01:00');
    const b = demoTrips('AMR', 'LEDN', '2026-12-02T08:30:00+01:00');
    const merged = mergeTrips([a, b]);
    const deps = merged.map((c) => c.plannedDeparture);
    expect(new Set(deps).size).toBe(deps.length);
  });
});
