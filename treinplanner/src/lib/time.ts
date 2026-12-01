/**
 * Tijdhulpjes. Alle rekenwerk gebeurt in epoch-milliseconden; de tijdzone
 * Europe/Amsterdam wordt alleen gebruikt bij het omzetten van/naar wandkloktijd.
 */
export const TZ = 'Europe/Amsterdam';
export const MINUTE = 60_000;

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

interface WallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallParts(epoch: number): WallParts {
  const out: Record<string, number> = {};
  for (const p of partsFormatter.formatToParts(new Date(epoch))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out as unknown as WallParts;
}

/** Verschil (in minuten) tussen Amsterdamse wandkloktijd en UTC op dit moment. */
export function amsterdamOffsetMinutes(epoch: number): number {
  const p = wallParts(epoch);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(epoch / 1000) * 1000) / MINUTE);
}

/** "HH:MM" → minuten na middernacht, of null als ongeldig. */
export function parseHHMM(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Datum (YYYY-MM-DD) + tijd (HH:MM) in Amsterdam → epoch ms. */
export function amsterdamEpoch(date: string, hhmm: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const minutes = parseHHMM(hhmm);
  if (!y || !mo || !d || minutes === null) throw new Error(`Ongeldige datum/tijd: ${date} ${hhmm}`);
  const naive = Date.UTC(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60);
  // Twee iteraties zijn genoeg om ook rond de zomertijdwissel goed uit te komen.
  let guess = naive - amsterdamOffsetMinutes(naive) * MINUTE;
  guess = naive - amsterdamOffsetMinutes(guess) * MINUTE;
  return guess;
}

/** Vandaag (of de datum van `now`) in Amsterdam als YYYY-MM-DD. */
export function amsterdamDate(now: number = Date.now()): string {
  const p = wallParts(now);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function addDays(date: string, days: number): string {
  const [y, mo, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Epoch → "HH:MM" in Amsterdam. */
export function formatHHMM(epoch: number): string {
  const p = wallParts(epoch);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** Minuten na middernacht → "HH:MM" (loopt door na 24:00 met modulo). */
export function minutesToHHMM(total: number): string {
  const t = ((total % 1440) + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

/** Epoch → RFC 3339 met Amsterdamse offset, bv. 2026-12-02T07:40:00+01:00. */
export function toAmsterdamIso(epoch: number): string {
  const p = wallParts(epoch);
  const off = amsterdamOffsetMinutes(epoch);
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return (
    `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/**
 * NS levert tijden als "2026-12-02T07:41:00+0100". Niet elke JS-engine
 * accepteert een offset zonder dubbele punt, dus die voegen we toe.
 */
export function parseNsDateTime(value: string | undefined | null): number | null {
  if (!value) return null;
  const normalized = value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const t = Date.parse(normalized);
  return Number.isNaN(t) ? null : t;
}

/** Duur in ms → "1 u 05 min", "23 min" of "<1 min". */
export function formatDuration(ms: number): string {
  if (ms < MINUTE) return '<1 min';
  const totalMin = Math.floor(ms / MINUTE);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} u ${pad(m)} min` : `${m} min`;
}

const dayFormatter = new Intl.DateTimeFormat('nl-NL', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** "2026-12-02" → "wo 2 dec" */
export function formatDayLabel(date: string): string {
  const [y, mo, d] = date.split('-').map(Number);
  return dayFormatter.format(new Date(Date.UTC(y, mo - 1, d))).replace(/\./g, '');
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
