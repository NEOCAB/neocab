import { parseHHMM } from './time';

export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  postcode: string;
  houseNumber: string;
  fromStation: string;
  toStation: string;
  targetArrival: string;
  marginMin: number;
  lastMileMin: number;
  homeToStationMin: number;
  theme: Theme;
}

export const DEFAULT_SETTINGS: Settings = {
  postcode: '1814 DR',
  houseNumber: '',
  fromStation: 'AMR',
  toStation: 'LEDN',
  targetArrival: '08:00',
  marginMin: 5,
  lastMileMin: 15,
  homeToStationMin: 10,
  theme: 'system',
};

const STORAGE_KEY = 'treinplanner:instellingen';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return sanitizeSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* opslag niet beschikbaar: instellingen gelden alleen voor deze sessie */
  }
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function sanitizeSettings(s: Settings): Settings {
  const d = DEFAULT_SETTINGS;
  return {
    postcode: typeof s.postcode === 'string' ? s.postcode : d.postcode,
    houseNumber: typeof s.houseNumber === 'string' ? s.houseNumber : d.houseNumber,
    fromStation: isStationCode(s.fromStation) ? s.fromStation.toUpperCase() : d.fromStation,
    toStation: isStationCode(s.toStation) ? s.toStation.toUpperCase() : d.toStation,
    targetArrival: parseHHMM(String(s.targetArrival)) !== null ? s.targetArrival : d.targetArrival,
    marginMin: clampInt(s.marginMin, 0, 60, d.marginMin),
    lastMileMin: clampInt(s.lastMileMin, 0, 120, d.lastMileMin),
    homeToStationMin: clampInt(s.homeToStationMin, 0, 120, d.homeToStationMin),
    theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system',
  };
}

export function isStationCode(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9]{2,8}$/.test(v);
}

export function isValidPostcode(v: string): boolean {
  return /^[1-9]\d{3}\s?[A-Za-z]{2}$/.test(v.trim());
}

export function normalizePostcode(v: string): string {
  const m = /^(\d{4})\s?([A-Za-z]{2})$/.exec(v.trim());
  return m ? `${m[1]} ${m[2].toUpperCase()}` : v.trim();
}
