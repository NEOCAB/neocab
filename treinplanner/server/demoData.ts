import type { NsTrip } from '../src/lib/types';
import { MINUTE, amsterdamOffsetMinutes } from '../src/lib/time';

/**
 * Voorbeeldgegevens voor demomodus (NS_DEMO=true): een kwartierdienst met
 * één overstap en ca. 57 minuten reistijd, met één vertraagde en één
 * geannuleerde trein zodat alle weergaven te zien zijn.
 */
export function demoTrips(from: string, to: string, dateTime: string): NsTrip[] {
  const pivot = Date.parse(dateTime);
  const ride = 57 * MINUTE;
  // Vertrekken op :04, :19, :34, :49 rond het gevraagde aankomstmoment.
  const firstDep = Math.floor((pivot - ride - 75 * MINUTE) / (15 * MINUTE)) * 15 * MINUTE + 4 * MINUTE;
  const trips: NsTrip[] = [];
  for (let i = 0; i < 10; i++) {
    const dep = firstDep + i * 15 * MINUTE;
    const arr = dep + ride;
    // Treinnummer volgt uit het vertrekmoment, zodat dezelfde trein in elk antwoord gelijk is.
    const slotNo = Math.round(dep / (15 * MINUTE));
    const slot = slotNo % 7;
    const delay = slot === 3 ? 4 * MINUTE : 0;
    const cancelled = slot === 5;
    const transfer = dep + 27 * MINUTE;
    trips.push({
      status: cancelled ? 'CANCELLED' : delay ? 'DISRUPTION' : 'NORMAL',
      transfers: 1,
      plannedDurationInMinutes: 57,
      actualDurationInMinutes: 57 + delay / MINUTE,
      legs: [
        {
          cancelled,
          origin: { name: from, plannedDateTime: ns(dep), plannedTrack: slot % 2 ? '4b' : '5', actualTrack: slot === 1 ? '6' : undefined },
          destination: { name: 'Haarlem', plannedDateTime: ns(transfer), actualDateTime: delay ? ns(transfer + delay) : undefined },
          product: { longCategoryName: 'Intercity', shortCategoryName: 'IC', number: String(3000 + (slotNo % 1000)) },
        },
        {
          origin: { name: 'Haarlem', plannedDateTime: ns(transfer + 4 * MINUTE), actualDateTime: delay ? ns(transfer + 4 * MINUTE + delay) : undefined },
          destination: { name: to, plannedDateTime: ns(arr), actualDateTime: delay ? ns(arr + delay) : undefined },
          product: { longCategoryName: 'Sprinter', shortCategoryName: 'SPR', number: String(5000 + (slotNo % 1000)) },
        },
      ],
    });
  }
  return trips;
}

/** Epoch → NS-notatie "2026-12-02T07:41:00+0100". */
function ns(epoch: number): string {
  const off = amsterdamOffsetMinutes(epoch);
  const local = new Date(epoch + off * MINUTE).toISOString().slice(0, 19);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${local}${sign}${String(Math.floor(a / 60)).padStart(2, '0')}${String(a % 60).padStart(2, '0')}`;
}
