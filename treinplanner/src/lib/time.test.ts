import { describe, expect, it } from 'vitest';
import {
  addDays,
  amsterdamDate,
  amsterdamEpoch,
  formatDayLabel,
  formatDuration,
  formatHHMM,
  parseHHMM,
  parseNsDateTime,
  toAmsterdamIso,
  MINUTE,
} from './time';

describe('tijdhulpjes', () => {
  it('rekent wintertijd en zomertijd om naar UTC', () => {
    expect(new Date(amsterdamEpoch('2026-12-02', '08:00')).toISOString()).toBe('2026-12-02T07:00:00.000Z');
    expect(new Date(amsterdamEpoch('2026-06-02', '08:00')).toISOString()).toBe('2026-06-02T06:00:00.000Z');
  });

  it('formatteert in Amsterdamse tijd en RFC 3339', () => {
    const t = amsterdamEpoch('2026-12-02', '07:41');
    expect(formatHHMM(t)).toBe('07:41');
    expect(toAmsterdamIso(t)).toBe('2026-12-02T07:41:00+01:00');
    expect(amsterdamDate(Date.parse('2026-12-01T23:30:00Z'))).toBe('2026-12-02');
  });

  it('leest NS-tijden met offset zonder dubbele punt', () => {
    expect(parseNsDateTime('2026-12-02T07:41:00+0100')).toBe(amsterdamEpoch('2026-12-02', '07:41'));
    expect(parseNsDateTime(undefined)).toBeNull();
    expect(parseNsDateTime('onzin')).toBeNull();
  });

  it('valideert HH:MM', () => {
    expect(parseHHMM('08:00')).toBe(480);
    expect(parseHHMM('24:00')).toBeNull();
    expect(parseHHMM('8')).toBeNull();
  });

  it('formatteert duur, datums en dagen', () => {
    expect(formatDuration(30_000)).toBe('<1 min');
    expect(formatDuration(23 * MINUTE)).toBe('23 min');
    expect(formatDuration(65 * MINUTE + 5000)).toBe('1 u 05 min');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(formatDayLabel('2026-12-02')).toBe('wo 2 dec');
  });
});
