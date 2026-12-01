// Pure logica: tijdzones, normaliseren van NS-reisadviezen en het kiezen van treinen.
// Geen DOM-afhankelijkheden, zodat dit met `node --test` getest kan worden.

export const TZ = 'Europe/Amsterdam';
const MIN = 60_000;

export const DEFAULT_SETTINGS = Object.freeze({
  postcode: '1814 DR',
  huisnummer: '',
  fromStation: 'AMR',
  fromName: 'Alkmaar',
  toStation: 'LEDN',
  toName: 'Leiden Centraal',
  targetTime: '08:00',
  marginMin: 5,
  lastLegMin: 15,
  homeToStationMin: 0,
  windowMin: 30,
  apiKey: '',
});

// ---------- Tijd ----------

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function zonedParts(ms) {
  const p = {};
  for (const { type, value } of partsFmt.formatToParts(new Date(ms))) p[type] = value;
  return p;
}

/** Verschil (minuten) tussen Amsterdamse kloktijd en UTC op moment `ms`. */
export function tzOffsetMinutes(ms) {
  const p = zonedParts(ms);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / MIN);
}

/** 'YYYY-MM-DD' + 'HH:MM' in Amsterdamse tijd → epoch-ms. */
export function zonedToEpoch(dateStr, timeStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let ms = guess - tzOffsetMinutes(guess) * MIN;
  ms = guess - tzOffsetMinutes(ms) * MIN; // tweede ronde rond de zomertijdwissel
  return ms;
}

/** ISO 8601 met Amsterdamse offset, bijv. 2026-12-02T07:45:00+01:00. */
export function toZonedIso(ms) {
  const p = zonedParts(ms);
  const off = tzOffsetMinutes(ms);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  const oh = String(Math.floor(a / 60)).padStart(2, '0');
  const om = String(a % 60).padStart(2, '0');
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${sign}${oh}:${om}`;
}

export function todayInAmsterdam(now = Date.now()) {
  const p = zonedParts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Vandaag, of morgen zodra het aankomstvenster van vandaag voorbij is. */
export function defaultDate(settings, now = Date.now()) {
  const today = todayInAmsterdam(now);
  const end = zonedToEpoch(today, settings.targetTime) + (Number(settings.windowMin) || 30) * MIN;
  if (now <= end) return today;
  const [y, m, d] = today.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return t.toISOString().slice(0, 10);
}

export function formatTime(ms) {
  if (ms == null || Number.isNaN(ms)) return '–';
  const p = zonedParts(ms);
  return `${p.hour}:${p.minute}`;
}

/** NS levert tijden als '2026-12-02T07:12:00+0100'; maak er geldige ISO van. */
export function parseNsDate(s) {
  if (!s) return null;
  const fixed = String(s).replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(fixed);
  return Number.isNaN(ms) ? null : ms;
}

export function formatDuration(min) {
  if (min == null || Number.isNaN(min)) return '–';
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} u ${String(m % 60).padStart(2, '0')}`;
}

export function formatCountdown(ms) {
  if (ms <= 0) return 'nu';
  const totalMin = Math.floor(ms / MIN);
  const sec = Math.floor((ms % MIN) / 1000);
  if (totalMin >= 24 * 60) {
    const d = Math.floor(totalMin / (24 * 60));
    return `${d} ${d === 1 ? 'dag' : 'dagen'}`;
  }
  if (totalMin >= 60) return `${Math.floor(totalMin / 60)} u ${String(totalMin % 60).padStart(2, '0')} min`;
  if (totalMin >= 10) return `${totalMin} min`;
  return `${totalMin}:${String(sec).padStart(2, '0')} min`;
}

// ---------- Normaliseren ----------

const CANCEL_STATUSES = new Set(['CANCELLED', 'NOT_POSSIBLE', 'CHANGE_NOT_POSSIBLE']);

function stop(s = {}) {
  return {
    name: s.name ?? '',
    planned: parseNsDate(s.plannedDateTime),
    actual: parseNsDate(s.actualDateTime),
    plannedTrack: s.plannedTrack ?? null,
    actualTrack: s.actualTrack ?? null,
  };
}

const delayMin = (st) =>
  st.planned != null && st.actual != null ? Math.round((st.actual - st.planned) / MIN) : 0;

/** Zet één NS-reisadvies (v3 trips[]) om naar een plat object. */
export function normalizeTrip(t) {
  const legs = Array.isArray(t?.legs) ? t.legs : [];
  const trainLegs = legs.filter((l) => !l.travelType || l.travelType === 'PUBLIC_TRANSIT');
  const first = legs[0] ?? {};
  const last = legs[legs.length - 1] ?? {};
  const dep = stop(first.origin);
  const arr = stop(last.destination);
  const status = t?.status ?? 'NORMAL';
  const cancelled =
    CANCEL_STATUSES.has(status) || legs.some((l) => l.cancelled === true);
  const partCancelled = legs.some((l) => l.partCancelled === true);
  const transfers = Number.isFinite(t?.transfers) ? t.transfers : Math.max(0, trainLegs.length - 1);
  const plannedDuration = t?.plannedDurationInMinutes ??
    (dep.planned != null && arr.planned != null ? (arr.planned - dep.planned) / MIN : null);
  const actualDuration = t?.actualDurationInMinutes ??
    ((dep.actual ?? dep.planned) != null && (arr.actual ?? arr.planned) != null
      ? ((arr.actual ?? arr.planned) - (dep.actual ?? dep.planned)) / MIN : plannedDuration);
  const products = trainLegs
    .map((l) => l.product?.displayName || l.product?.shortCategoryName || l.name)
    .filter(Boolean);
  const message =
    t?.primaryMessage?.title || t?.primaryMessage?.message?.text ||
    (Array.isArray(t?.messages) && t.messages[0]?.text) || null;
  return {
    key: [dep.planned, arr.planned, transfers, first.product?.number ?? first.name ?? ''].join('|'),
    status,
    cancelled,
    partCancelled,
    transfers,
    depPlanned: dep.planned,
    depActual: dep.actual ?? dep.planned,
    arrPlanned: arr.planned,
    arrActual: arr.actual ?? arr.planned,
    depTrack: dep.actualTrack ?? dep.plannedTrack,
    depTrackChanged: !!(dep.actualTrack && dep.plannedTrack && dep.actualTrack !== dep.plannedTrack),
    arrTrack: arr.actualTrack ?? arr.plannedTrack,
    depDelay: delayMin(dep),
    arrDelay: delayMin(arr),
    plannedDuration,
    actualDuration,
    products,
    message,
  };
}

/** Normaliseer één of meer NS-antwoorden, ontdubbel en sorteer op vertrek. */
export function normalizeResponses(responses) {
  const map = new Map();
  for (const r of responses) {
    for (const t of r?.trips ?? []) {
      const n = normalizeTrip(t);
      if (n.depPlanned == null || n.arrPlanned == null) continue;
      map.set(n.key, n); // latere antwoorden zijn actueler
    }
  }
  return [...map.values()].sort((a, b) => a.depPlanned - b.depPlanned);
}

// ---------- Beoordelen ----------

/**
 * Bereken per verbinding de aankomst bij het LUMC en de marge t.o.v. de doelaankomst.
 * tone: 'green' (ruim), 'orange' (< 5 min marge), 'red' (niet haalbaar), 'late' (komt na doeltijd).
 */
export function evaluate(trips, settings, dateStr, now = Date.now()) {
  const target = zonedToEpoch(dateStr, settings.targetTime);
  const lastLeg = Number(settings.lastLegMin) || 0;
  return trips.map((t) => {
    const lumcArr = t.arrActual + lastLeg * MIN;
    const slackMin = Math.floor((target - lumcArr) / MIN);
    const departed = t.depActual < now;
    let tone;
    let reason = null;
    if (t.cancelled) { tone = 'red'; reason = 'Geannuleerd'; }
    else if (departed) { tone = 'red'; reason = 'Al vertrokken'; }
    else if (slackMin < 0) { tone = 'late'; }
    else if (slackMin < 5) { tone = 'orange'; }
    else { tone = 'green'; }
    return { ...t, lumcArr, slackMin, departed, tone, reason };
  });
}

/**
 * Hoofdkaart: laatst mogelijke vertrek met minstens de ingestelde marge.
 * Lukt dat niet, dan de laatste die nog net op tijd is (krap), anders null.
 */
export function pickMain(evaluated, settings) {
  const margin = Number(settings.marginMin) || 0;
  const usable = evaluated.filter((t) => !t.cancelled && !t.departed);
  const byLatestDep = (a, b) => b.depActual - a.depActual;
  const safe = usable.filter((t) => t.slackMin >= margin).sort(byLatestDep);
  if (safe.length) return { trip: safe[0], tight: false };
  const tight = usable.filter((t) => t.slackMin >= 0).sort(byLatestDep);
  if (tight.length) return { trip: tight[0], tight: true };
  return null;
}

/** Verbindingen die tussen doeltijd en doeltijd + venster aankomen op het station of bij het LUMC. */
export function windowOptions(evaluated, settings, dateStr) {
  const start = zonedToEpoch(dateStr, settings.targetTime);
  const end = start + (Number(settings.windowMin) || 30) * MIN;
  const inWin = (ms) => ms >= start && ms <= end;
  return evaluated
    .filter((t) => inWin(t.arrActual) || inWin(t.lumcArr))
    .sort((a, b) => a.arrActual - b.arrActual || a.depActual - b.depActual);
}

/** Tijdstippen (station-aankomst) waarvoor we NS bevragen met searchForArrival=true. */
export function queryTimes(settings, dateStr) {
  const target = zonedToEpoch(dateStr, settings.targetTime);
  const lastLeg = (Number(settings.lastLegMin) || 0) * MIN;
  const margin = (Number(settings.marginMin) || 0) * MIN;
  const win = (Number(settings.windowMin) || 30) * MIN;
  return [target - lastLeg - margin, target + win].map(toZonedIso);
}

export function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  const num = (v, d, lo, hi) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
  s.marginMin = num(s.marginMin, 5, 0, 60);
  s.lastLegMin = num(s.lastLegMin, 15, 0, 120);
  s.homeToStationMin = num(s.homeToStationMin, 0, 0, 120);
  s.windowMin = num(s.windowMin, 30, 5, 120);
  if (!/^\d{2}:\d{2}$/.test(s.targetTime)) s.targetTime = DEFAULT_SETTINGS.targetTime;
  for (const k of ['postcode', 'huisnummer', 'fromStation', 'fromName', 'toStation', 'toName', 'apiKey']) {
    s[k] = String(s[k] ?? '').trim();
  }
  if (!s.fromStation) { s.fromStation = DEFAULT_SETTINGS.fromStation; s.fromName = DEFAULT_SETTINGS.fromName; }
  if (!s.toStation) { s.toStation = DEFAULT_SETTINGS.toStation; s.toName = DEFAULT_SETTINGS.toName; }
  return s;
}

export function isValidPostcode(pc) {
  return /^[1-9]\d{3}\s?[A-Za-z]{2}$/.test(String(pc).trim());
}
