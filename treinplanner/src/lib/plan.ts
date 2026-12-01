import type { Connection } from './types';
import { MINUTE } from './time';

/** Onder deze marge (minuten) kleurt een verbinding oranje. */
export const TIGHT_MARGIN_MIN = 5;
/** Lengte van het optievenster na de doelaankomst (minuten). */
export const WINDOW_MIN = 30;

export type MarginLevel = 'ruim' | 'krap' | 'niet';

export interface PlanInput {
  /** Doelaankomst bij het LUMC, epoch ms. */
  target: number;
  /** Veiligheidsmarge in minuten. */
  marginMin: number;
  /** Reistijd station → LUMC in minuten. */
  lastMileMin: number;
}

/** Aankomsttijd bij het LUMC. */
export function lumcArrival(c: Connection, lastMileMin: number): number {
  return c.arrival + lastMileMin * MINUTE;
}

/** Uiterste aankomsttijd bij het LUMC: doelaankomst min marge. */
export function latestAllowedArrival(target: number, marginMin: number): number {
  return target - marginMin * MINUTE;
}

/**
 * Marge in minuten tussen aankomst bij het LUMC en de doelaankomst.
 * Positief = eerder dan de doeltijd, negatief = te laat.
 */
export function marginMinutes(c: Connection, target: number, lastMileMin: number): number {
  return Math.floor((target - lumcArrival(c, lastMileMin)) / MINUTE);
}

/**
 * Kleurcodering:
 * - niet  (rood):   geannuleerd, of aankomst bij het LUMC na de doelaankomst
 * - krap  (oranje): minder dan 5 minuten marge tot de doelaankomst
 * - ruim  (groen):  5 minuten of meer marge
 */
export function classifyMargin(margin: number, cancelled = false): MarginLevel {
  if (cancelled || margin < 0) return 'niet';
  if (margin < TIGHT_MARGIN_MIN) return 'krap';
  return 'ruim';
}

/**
 * De trein met het laatst mogelijke vertrek die vóór (doelaankomst − marge)
 * bij het LUMC is. Geannuleerde verbindingen tellen niet mee.
 * Bij gelijk vertrek wint de vroegste aankomst.
 */
export function selectMainConnection(connections: Connection[], input: PlanInput): Connection | null {
  const deadline = latestAllowedArrival(input.target, input.marginMin);
  let best: Connection | null = null;
  for (const c of connections) {
    if (c.cancelled) continue;
    if (lumcArrival(c, input.lastMileMin) > deadline) continue;
    if (
      !best ||
      c.departure > best.departure ||
      (c.departure === best.departure && c.arrival < best.arrival)
    ) {
      best = c;
    }
  }
  return best;
}

export interface WindowInput {
  windowStart: number;
  windowEnd: number;
  lastMileMin: number;
}

/** Venster [doelaankomst, doelaankomst + 30 min]. */
export function optionsWindow(target: number): { windowStart: number; windowEnd: number } {
  return { windowStart: target, windowEnd: target + WINDOW_MIN * MINUTE };
}

/**
 * Alle verbindingen die binnen het venster aankomen op het station óf bij het
 * LUMC (grenzen inclusief), oplopend gesorteerd op aankomsttijd.
 * Geannuleerde verbindingen blijven zichtbaar (gemarkeerd).
 */
export function filterWindow(connections: Connection[], input: WindowInput): Connection[] {
  const inWindow = (t: number) => t >= input.windowStart && t <= input.windowEnd;
  return connections
    .filter((c) => inWindow(c.arrival) || inWindow(lumcArrival(c, input.lastMileMin)))
    .sort((a, b) => a.arrival - b.arrival || a.departure - b.departure);
}

/** Uiterlijk vertrekmoment van huis: treinvertrek min reistijd huis → station. */
export function leaveHomeBy(c: Connection, homeToStationMin: number): number {
  return c.departure - homeToStationMin * MINUTE;
}

/**
 * Aankomsttijden op het station waarvoor we de NS API bevragen
 * (searchForArrival). Samen dekken ze de hoofdkaart en het hele venster.
 */
export function queryArrivalTimes(input: PlanInput): number[] {
  const mainStation = latestAllowedArrival(input.target, input.marginMin) - input.lastMileMin * MINUTE;
  const { windowEnd } = optionsWindow(input.target);
  const windowStartStation = input.target - input.lastMileMin * MINUTE;
  const times = [mainStation, windowStartStation, windowEnd];
  return [...new Set(times)].sort((a, b) => a - b);
}
