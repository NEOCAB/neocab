import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  zonedToEpoch, toZonedIso, formatTime, parseNsDate, normalizeTrip, normalizeResponses,
  evaluate, pickMain, windowOptions, queryTimes, sanitizeSettings, formatCountdown,
  isValidPostcode, DEFAULT_SETTINGS, defaultDate,
} from '../public/logic.js';
import { demoTrips } from '../demo.js';

const S = sanitizeSettings(DEFAULT_SETTINGS);
const DAY = '2026-12-02';
const EARLY = zonedToEpoch(DAY, '05:00'); // "nu" ruim vóór alle treinen

function trip({ dep, arr, depDelay = 0, arrDelay = 0, transfers = 1, status = 'NORMAL', cancelled = false }) {
  const d = (t, delay) => {
    const ms = zonedToEpoch(DAY, t);
    return [toZonedIso(ms).replace(/:(\d{2})$/, '$1'), toZonedIso(ms + delay * 60000).replace(/:(\d{2})$/, '$1')];
  };
  const [dp, da] = d(dep, depDelay);
  const [ap, aa] = d(arr, arrDelay);
  return {
    status, transfers,
    legs: [{
      cancelled, product: { number: dep, displayName: 'NS Intercity' },
      origin: { name: 'Alkmaar', plannedDateTime: dp, actualDateTime: da, plannedTrack: '4' },
      destination: { name: 'Leiden Centraal', plannedDateTime: ap, actualDateTime: aa, plannedTrack: '9a' },
    }],
  };
}

test('tijdzone: winter- en zomertijd', () => {
  assert.equal(toZonedIso(zonedToEpoch('2026-12-02', '08:00')), '2026-12-02T08:00:00+01:00');
  assert.equal(toZonedIso(zonedToEpoch('2026-07-01', '08:00')), '2026-07-01T08:00:00+02:00');
  assert.equal(formatTime(zonedToEpoch('2026-03-29', '07:30')), '07:30'); // dag van de wissel
});

test('NS-datum zonder dubbele punt in offset', () => {
  assert.equal(parseNsDate('2026-12-02T07:12:00+0100'), Date.parse('2026-12-02T06:12:00Z'));
  assert.equal(parseNsDate(null), null);
});

test('normalizeTrip leest vertraging, spoor en annulering', () => {
  const n = normalizeTrip(trip({ dep: '06:52', arr: '07:50', depDelay: 4, arrDelay: 3 }));
  assert.equal(n.depDelay, 4);
  assert.equal(n.arrDelay, 3);
  assert.equal(n.depTrack, '4');
  assert.equal(n.cancelled, false);
  assert.ok(normalizeTrip(trip({ dep: '06:52', arr: '07:50', status: 'CANCELLED' })).cancelled);
  assert.ok(normalizeTrip(trip({ dep: '06:52', arr: '07:50', cancelled: true })).cancelled);
});

test('hoofdkaart: laatste vertrek met marge', () => {
  const trips = normalizeResponses([{ trips: [
    trip({ dep: '06:22', arr: '07:20' }),
    trip({ dep: '06:37', arr: '07:35' }), // LUMC 07:50 → 10 min marge
    trip({ dep: '06:52', arr: '07:42' }), // LUMC 07:57 → 3 min: te krap voor marge 5
    trip({ dep: '07:07', arr: '08:05' }),
  ] }]);
  const ev = evaluate(trips, S, DAY, EARLY);
  const pick = pickMain(ev, S);
  assert.equal(formatTime(pick.trip.depActual), '06:37');
  assert.equal(pick.tight, false);
  assert.equal(pick.trip.tone, 'green');
  assert.equal(ev.find((t) => formatTime(t.depActual) === '06:52').tone, 'orange');
  assert.equal(ev.find((t) => formatTime(t.depActual) === '07:07').tone, 'late');
});

test('hoofdkaart: vertraging en annulering schuiven de keuze op', () => {
  const trips = normalizeResponses([{ trips: [
    trip({ dep: '06:22', arr: '07:20' }),
    trip({ dep: '06:37', arr: '07:35', status: 'CANCELLED' }),
    trip({ dep: '06:40', arr: '07:38', arrDelay: 8 }), // LUMC 08:01 → te laat
  ] }]);
  const ev = evaluate(trips, S, DAY, EARLY);
  assert.equal(formatTime(pickMain(ev, S).trip.depActual), '06:22');
  assert.equal(ev.find((t) => t.cancelled).tone, 'red');
});

test('hoofdkaart: valt terug op krappe optie, en null als niets haalbaar is', () => {
  const tight = normalizeResponses([{ trips: [trip({ dep: '06:52', arr: '07:42' })] }]);
  const p = pickMain(evaluate(tight, S, DAY, EARLY), S);
  assert.equal(p.tight, true);
  const now = zonedToEpoch(DAY, '07:00'); // trein al vertrokken
  assert.equal(pickMain(evaluate(tight, S, DAY, now), S), null);
});

test('venster 08:00–08:30 op station óf LUMC, gesorteerd op aankomst', () => {
  const trips = normalizeResponses([{ trips: [
    trip({ dep: '06:37', arr: '07:35' }), // LUMC 07:50 → buiten venster
    trip({ dep: '06:52', arr: '07:50' }), // LUMC 08:05 → binnen
    trip({ dep: '07:22', arr: '08:20' }), // station binnen, LUMC 08:35
    trip({ dep: '07:07', arr: '08:05' }),
    trip({ dep: '07:37', arr: '08:35' }), // buiten
  ] }]);
  const rows = windowOptions(evaluate(trips, S, DAY, EARLY), S, DAY);
  assert.deepEqual(rows.map((r) => formatTime(r.depActual)), ['06:52', '07:07', '07:22']);
});

test('queryTimes vraagt rond de laatste aankomsttijd en het einde van het venster', () => {
  assert.deepEqual(queryTimes(S, DAY), ['2026-12-02T07:40:00+01:00', '2026-12-02T08:30:00+01:00']);
});

test('demodata past in de normalisatie en levert een keuze op', () => {
  const resp = queryTimes(S, DAY).map((dt) => demoTrips({ dateTime: dt, searchForArrival: true }));
  const ev = evaluate(normalizeResponses(resp), S, DAY, EARLY);
  assert.ok(pickMain(ev, S));
  assert.ok(windowOptions(ev, S, DAY).length >= 1);
});

test('instellingen en hulpfuncties', () => {
  const s = sanitizeSettings({ marginMin: '-3', lastLegMin: 'abc', targetTime: '8u', fromStation: '' });
  assert.equal(s.marginMin, 0);
  assert.equal(s.lastLegMin, 15);
  assert.equal(s.targetTime, '08:00');
  assert.equal(s.fromStation, 'AMR');
  assert.ok(isValidPostcode('1814 DR'));
  assert.ok(isValidPostcode('1814dr'));
  assert.ok(!isValidPostcode('0814 DR'));
  assert.equal(formatCountdown(23 * 60000 + 5000), '23 min');
  assert.equal(formatCountdown(4 * 60000 + 7000), '4:07 min');
  assert.equal(formatCountdown(75 * 60000), '1 u 15 min');
});

test('standaarddatum: vandaag tot het einde van het venster, daarna morgen', () => {
  assert.equal(defaultDate(S, zonedToEpoch('2026-12-01', '08:15')), '2026-12-01');
  assert.equal(defaultDate(S, zonedToEpoch('2026-12-01', '21:40')), '2026-12-02');
  assert.equal(defaultDate(S, zonedToEpoch('2026-12-31', '22:00')), '2027-01-01');
});
