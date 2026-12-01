import { describe, expect, it } from 'vitest';
import type { Connection } from './types';
import {
  classifyMargin,
  filterWindow,
  latestAllowedArrival,
  leaveHomeBy,
  lumcArrival,
  marginMinutes,
  optionsWindow,
  queryArrivalTimes,
  selectMainConnection,
} from './plan';
import { amsterdamEpoch, formatHHMM, MINUTE } from './time';

const DATE = '2026-12-02';
const at = (hhmm: string) => amsterdamEpoch(DATE, hhmm);

function conn(dep: string, arr: string, extra: Partial<Connection> = {}): Connection {
  const departure = at(dep);
  const arrival = at(arr);
  return {
    id: `${dep}-${arr}`,
    departure,
    plannedDeparture: departure,
    arrival,
    plannedArrival: arrival,
    departureTrack: '5',
    trackChanged: false,
    transfers: 1,
    durationMin: (arrival - departure) / MINUTE,
    departureDelayMin: 0,
    arrivalDelayMin: 0,
    cancelled: false,
    status: 'NORMAL',
    products: ['Intercity'],
    ...extra,
  };
}

const plan = { target: at('08:00'), marginMin: 5, lastMileMin: 15 };

// Kwartierdienst, 57 minuten reistijd.
const schedule = [
  conn('06:04', '07:01'),
  conn('06:19', '07:16'),
  conn('06:34', '07:31'),
  conn('06:49', '07:46'),
  conn('07:04', '08:01'),
  conn('07:19', '08:16'),
  conn('07:34', '08:31'),
];

describe('laatst haalbare vertrektijd', () => {
  it('kiest de trein met het laatste vertrek die vóór doel − marge bij het LUMC is', () => {
    // 06:34 → station 07:31 → LUMC 07:46 (≤ 07:55). 06:49 → LUMC 08:01 (te laat).
    const main = selectMainConnection(schedule, plan);
    expect(main && formatHHMM(main.departure)).toBe('06:34');
  });

  it('accepteert een aankomst precies op doel − marge', () => {
    const exact = conn('06:43', '07:40'); // LUMC 07:55
    const main = selectMainConnection([...schedule, exact], plan);
    expect(main && formatHHMM(main.departure)).toBe('06:43');
  });

  it('slaat geannuleerde treinen over', () => {
    const list = schedule.map((c) => (formatHHMM(c.departure) === '06:34' ? { ...c, cancelled: true } : c));
    const main = selectMainConnection(list, plan);
    expect(main && formatHHMM(main.departure)).toBe('06:19');
  });

  it('rekent met de actuele (vertraagde) aankomst', () => {
    const late = { ...conn('06:34', '07:31'), arrival: at('07:42'), arrivalDelayMin: 11 }; // LUMC 07:57
    const list = schedule.map((c) => (formatHHMM(c.departure) === '06:34' ? late : c));
    const main = selectMainConnection(list, plan);
    expect(main && formatHHMM(main.departure)).toBe('06:19');
  });

  it('kiest bij gelijk vertrek de snelste verbinding', () => {
    const slow = conn('06:34', '07:38');
    const main = selectMainConnection([slow, conn('06:34', '07:31')], plan);
    expect(main && formatHHMM(main.arrival)).toBe('07:31');
  });

  it('geeft null als geen enkele trein op tijd is', () => {
    expect(selectMainConnection([conn('07:04', '08:01')], plan)).toBeNull();
    expect(selectMainConnection([], plan)).toBeNull();
  });

  it('acceptatie: toont nooit een trein die na 07:55 bij het LUMC aankomt', () => {
    // Elke minuut een trein met wisselende reistijd en vertraging.
    const many: Connection[] = [];
    for (let m = 0; m < 180; m++) {
      const dep = at('05:30') + m * MINUTE;
      const ride = (40 + ((m * 7) % 30)) * MINUTE;
      const delay = ((m * 13) % 9) * MINUTE;
      many.push({
        ...conn('05:30', '06:30'),
        id: String(m),
        departure: dep,
        plannedDeparture: dep,
        plannedArrival: dep + ride,
        arrival: dep + ride + delay,
        cancelled: m % 11 === 0,
      });
    }
    for (const marginMin of [0, 5, 10]) {
      const main = selectMainConnection(many, { ...plan, marginMin });
      expect(main).not.toBeNull();
      expect(lumcArrival(main!, 15)).toBeLessThanOrEqual(at('08:00') - marginMin * MINUTE);
      expect(main!.cancelled).toBe(false);
      // En er is geen haalbare trein die later vertrekt.
      const later = many.filter(
        (c) => !c.cancelled && c.departure > main!.departure && lumcArrival(c, 15) <= at('08:00') - marginMin * MINUTE,
      );
      expect(later).toHaveLength(0);
    }
  });
});

describe('venster 08:00–08:30', () => {
  const win = { ...optionsWindow(at('08:00')), lastMileMin: 15 };

  it('neemt verbindingen op die op het station of bij het LUMC in het venster aankomen', () => {
    const result = filterWindow(schedule, win).map((c) => formatHHMM(c.arrival));
    // 07:46 (LUMC 08:01), 08:01, 08:16 — niet 07:31 (LUMC 07:46) en niet 08:31.
    expect(result).toEqual(['07:46', '08:01', '08:16']);
  });

  it('gebruikt inclusieve grenzen', () => {
    const edges = [conn('06:48', '07:45'), conn('07:33', '08:30'), conn('07:34', '08:31'), conn('06:47', '07:44')];
    const result = filterWindow(edges, win).map((c) => formatHHMM(c.arrival));
    expect(result).toEqual(['07:45', '08:30']);
  });

  it('sorteert oplopend op aankomsttijd, ook bij ongesorteerde invoer', () => {
    const shuffled = [schedule[5], schedule[3], schedule[4]];
    const result = filterWindow(shuffled, win).map((c) => c.arrival);
    expect(result).toEqual([...result].sort((a, b) => a - b));
  });

  it('acceptatie: bevat alleen verbindingen die tussen 08:00 en 08:30 aankomen', () => {
    const result = filterWindow(schedule, win);
    for (const c of result) {
      const station = c.arrival >= at('08:00') && c.arrival <= at('08:30');
      const lumc = lumcArrival(c, 15) >= at('08:00') && lumcArrival(c, 15) <= at('08:30');
      expect(station || lumc).toBe(true);
    }
  });

  it('houdt geannuleerde verbindingen zichtbaar', () => {
    const list = [{ ...conn('07:04', '08:01'), cancelled: true }];
    expect(filterWindow(list, win)).toHaveLength(1);
  });

  it('venster schuift mee met de doelaankomst', () => {
    const w = optionsWindow(at('09:15'));
    expect(formatHHMM(w.windowStart)).toBe('09:15');
    expect(formatHHMM(w.windowEnd)).toBe('09:45');
  });
});

describe('marge en kleurcodering', () => {
  it('berekent de marge tot de doelaankomst inclusief laatste stuk', () => {
    expect(marginMinutes(conn('06:34', '07:31'), at('08:00'), 15)).toBe(14);
    expect(marginMinutes(conn('06:49', '07:46'), at('08:00'), 15)).toBe(-1);
    expect(marginMinutes(conn('06:49', '07:46'), at('08:00'), 10)).toBe(4);
  });

  it('uiterste aankomst is doel min marge', () => {
    expect(formatHHMM(latestAllowedArrival(at('08:00'), 5))).toBe('07:55');
  });

  it('groen bij 5 minuten of meer, oranje bij minder dan 5, rood als niet haalbaar', () => {
    expect(classifyMargin(14)).toBe('ruim');
    expect(classifyMargin(5)).toBe('ruim');
    expect(classifyMargin(4)).toBe('krap');
    expect(classifyMargin(0)).toBe('krap');
    expect(classifyMargin(-1)).toBe('niet');
    expect(classifyMargin(20, true)).toBe('niet');
  });
});

describe('overig', () => {
  it('vertrek van huis = treinvertrek min reistijd naar het station', () => {
    expect(formatHHMM(leaveHomeBy(conn('06:34', '07:31'), 10))).toBe('06:24');
  });

  it('bevraagt de API rond de hoofdkaart en het hele venster', () => {
    const times = queryArrivalTimes(plan).map(formatHHMM);
    expect(times).toEqual(['07:40', '07:45', '08:30']);
  });
});
