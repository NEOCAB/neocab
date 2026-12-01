// Fictieve reisadviezen in de vorm van de NS v3 trips-API, voor de demomodus en tests.
// Patroon: elke 15 minuten een Intercity naar Haarlem met overstap op een Sprinter
// naar Leiden Centraal; deterministische vertragingen en één annulering.

const MIN = 60_000;

function nsDate(ms) {
  // Formatteer als '2026-12-02T07:12:00+0100' (Amsterdamse tijd), zoals NS doet.
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Amsterdam', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = {};
  for (const { type, value } of fmt.formatToParts(new Date(ms))) p[type] = value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const off = Math.round((asUtc - Math.floor(ms / 1000) * 1000) / MIN);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${sign}${String(Math.floor(a / 60)).padStart(2, '0')}${String(a % 60).padStart(2, '0')}`;
}

function stopObj(name, planned, delay, track, newTrack) {
  return {
    name,
    plannedDateTime: nsDate(planned),
    actualDateTime: nsDate(planned + delay * MIN),
    plannedTrack: track,
    actualTrack: newTrack ?? track,
  };
}

export function demoTrips({ dateTime, searchForArrival, fromName = 'Alkmaar', toName = 'Leiden Centraal' }) {
  const ref = Date.parse(dateTime);
  if (Number.isNaN(ref)) return { trips: [] };
  const travel = 58;
  const depRef = searchForArrival ? ref - travel * MIN : ref;
  // Rond af naar het dichtstbijzijnde vertrekslot op :07/:22/:37/:52.
  const slot = 15 * MIN;
  const offset = 7 * MIN;
  const base = Math.floor((depRef - offset) / slot) * slot + offset;
  const trips = [];
  for (let i = -3; i <= 3; i++) {
    const dep = base + i * slot;
    const n = Math.floor(dep / slot);
    const delay = n % 7 === 3 ? 4 : n % 11 === 5 ? 9 : 0;
    const cancelled = n % 13 === 8;
    const transferDep = dep + 23 * MIN;
    const arr = dep + travel * MIN;
    const trainNo = 3000 + (n % 100) * 2;
    trips.push({
      idx: trips.length,
      uid: `demo-${dep}`,
      ctxRecon: `demo-${dep}`,
      plannedDurationInMinutes: travel,
      actualDurationInMinutes: travel + (delay > 6 ? delay - 4 : 0),
      transfers: 1,
      status: cancelled ? 'CANCELLED' : delay ? 'DISRUPTION' : 'NORMAL',
      primaryMessage: cancelled ? { title: 'Trein rijdt niet (demo)' } : undefined,
      legs: [
        {
          idx: '0', name: `NS Intercity ${trainNo}`, travelType: 'PUBLIC_TRANSIT', cancelled,
          direction: 'Amsterdam Centraal',
          product: { number: String(trainNo), shortCategoryName: 'IC', displayName: 'NS Intercity' },
          origin: stopObj(fromName, dep, delay, '4', n % 9 === 2 ? '5' : undefined),
          destination: stopObj('Haarlem', dep + 19 * MIN, delay, '6'),
        },
        {
          idx: '1', name: `NS Sprinter ${5400 + (n % 100)}`, travelType: 'PUBLIC_TRANSIT', cancelled: false,
          direction: 'Den Haag Centraal',
          product: { number: String(5400 + (n % 100)), shortCategoryName: 'SPR', displayName: 'NS Sprinter' },
          origin: stopObj('Haarlem', transferDep, delay > 6 ? delay - 4 : 0, '3'),
          destination: stopObj(toName, arr, delay > 6 ? delay - 4 : 0, '9a'),
        },
      ],
    });
  }
  return { trips };
}

export const DEMO_STATIONS = [
  ['AMR', 'Alkmaar'], ['AMRN', 'Alkmaar Noord'], ['HLM', 'Haarlem'], ['ASD', 'Amsterdam Centraal'],
  ['SHL', 'Schiphol Airport'], ['LEDN', 'Leiden Centraal'], ['LDL', 'Leiden Lammenschans'],
  ['GVC', 'Den Haag Centraal'], ['HN', 'Hoorn'], ['ZD', 'Zaandam'],
];
