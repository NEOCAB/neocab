import { describe, expect, it } from 'vitest';
import { mergeTrips, toConnection } from './trips';
import type { NsTrip } from './types';
import { formatHHMM } from './time';

const trip = (over: Partial<NsTrip> = {}): NsTrip => ({
  status: 'NORMAL',
  transfers: 1,
  plannedDurationInMinutes: 57,
  legs: [
    {
      origin: { plannedDateTime: '2026-12-02T06:34:00+0100', plannedTrack: '5' },
      destination: { plannedDateTime: '2026-12-02T07:01:00+0100' },
      product: { longCategoryName: 'Intercity', number: '3041' },
    },
    {
      origin: { plannedDateTime: '2026-12-02T07:05:00+0100' },
      destination: { plannedDateTime: '2026-12-02T07:31:00+0100' },
      product: { longCategoryName: 'Sprinter', number: '5041' },
    },
  ],
  ...over,
});

describe('toConnection', () => {
  it('leest geplande tijden, spoor en overstappen', () => {
    const c = toConnection(trip())!;
    expect(formatHHMM(c.departure)).toBe('06:34');
    expect(formatHHMM(c.arrival)).toBe('07:31');
    expect(c.departureTrack).toBe('5');
    expect(c.transfers).toBe(1);
    expect(c.durationMin).toBe(57);
    expect(c.products).toEqual(['Intercity', 'Sprinter']);
    expect(c.cancelled).toBe(false);
  });

  it('gebruikt actuele tijden en berekent vertraging en spoorwijziging', () => {
    const t = trip({ actualDurationInMinutes: 61 });
    t.legs[0].origin.actualDateTime = '2026-12-02T06:36:00+0100';
    t.legs[0].origin.actualTrack = '7';
    t.legs[1].destination.actualDateTime = '2026-12-02T07:35:00+0100';
    const c = toConnection(t)!;
    expect(c.departureDelayMin).toBe(2);
    expect(c.arrivalDelayMin).toBe(4);
    expect(formatHHMM(c.arrival)).toBe('07:35');
    expect(c.departureTrack).toBe('7');
    expect(c.trackChanged).toBe(true);
    expect(c.durationMin).toBe(61);
  });

  it('markeert annuleringen en onmogelijke overstappen als niet haalbaar', () => {
    expect(toConnection(trip({ status: 'CANCELLED' }))!.cancelled).toBe(true);
    expect(toConnection(trip({ status: 'CHANGE_NOT_POSSIBLE' }))!.cancelled).toBe(true);
    const t = trip();
    t.legs[1].cancelled = true;
    expect(toConnection(t)!.cancelled).toBe(true);
  });

  it('kan omgaan met zomertijd-offsets', () => {
    const t = trip();
    t.legs[0].origin.plannedDateTime = '2026-07-01T06:34:00+0200';
    expect(formatHHMM(toConnection(t)!.departure)).toBe('06:34');
  });

  it('negeert adviezen zonder bruikbare tijden', () => {
    expect(toConnection({ legs: [] })).toBeNull();
  });
});

describe('mergeTrips', () => {
  it('ontdubbelt dezelfde reis uit meerdere antwoorden en sorteert op aankomst', () => {
    const later = trip();
    later.legs[0].origin.plannedDateTime = '2026-12-02T06:49:00+0100';
    later.legs[1].destination.plannedDateTime = '2026-12-02T07:46:00+0100';
    const merged = mergeTrips([[later, trip()], [trip()]]);
    expect(merged.map((c) => formatHHMM(c.arrival))).toEqual(['07:31', '07:46']);
  });
});
