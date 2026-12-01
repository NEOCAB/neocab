import type { Connection, NsTrip } from './types';
import { MINUTE, parseNsDateTime } from './time';

/** Statussen waarbij de reis als geheel niet haalbaar is. */
const NOT_FEASIBLE_STATUSES = new Set(['CANCELLED', 'CHANGE_NOT_POSSIBLE']);

/**
 * Zet één NS-reisadvies om naar een Connection. Geeft null terug voor
 * adviezen zonder treindeel of zonder bruikbare tijden.
 */
export function toConnection(trip: NsTrip): Connection | null {
  // Loopdelen (bv. overstap te voet) tellen niet mee voor vertrek/aankomst.
  const legs = trip.legs ?? [];
  if (legs.length === 0) return null;
  const first = legs[0];
  const last = legs[legs.length - 1];

  const plannedDeparture = parseNsDateTime(first.origin?.plannedDateTime);
  const plannedArrival = parseNsDateTime(last.destination?.plannedDateTime);
  if (plannedDeparture === null || plannedArrival === null) return null;

  const departure = parseNsDateTime(first.origin?.actualDateTime) ?? plannedDeparture;
  const arrival = parseNsDateTime(last.destination?.actualDateTime) ?? plannedArrival;

  const status = trip.status ?? 'NORMAL';
  const cancelled =
    NOT_FEASIBLE_STATUSES.has(status) ||
    legs.some((l) => l.cancelled === true || l.reachable === false);

  const plannedTrack = first.origin?.plannedTrack ?? null;
  const actualTrack = first.origin?.actualTrack ?? null;

  const products = legs
    .map((l) => l.product?.longCategoryName ?? l.product?.shortCategoryName)
    .filter((p): p is string => Boolean(p));

  return {
    id: connectionKey(plannedDeparture, plannedArrival, legs.map((l) => l.product?.number ?? '').join('-')),
    departure,
    plannedDeparture,
    arrival,
    plannedArrival,
    departureTrack: actualTrack ?? plannedTrack,
    trackChanged: Boolean(actualTrack && plannedTrack && actualTrack !== plannedTrack),
    transfers: trip.transfers ?? Math.max(0, legs.length - 1),
    durationMin: trip.actualDurationInMinutes ?? trip.plannedDurationInMinutes ?? Math.round((arrival - departure) / MINUTE),
    departureDelayMin: Math.max(0, Math.round((departure - plannedDeparture) / MINUTE)),
    arrivalDelayMin: Math.max(0, Math.round((arrival - plannedArrival) / MINUTE)),
    cancelled,
    status,
    products,
  };
}

function connectionKey(dep: number, arr: number, trains: string): string {
  return `${dep}-${arr}-${trains}`;
}

/**
 * Voegt de resultaten van meerdere zoekvragen samen. Dezelfde reis komt vaak
 * in meer dan één antwoord voor; de laatst ontvangen versie wint (die is het
 * meest actueel).
 */
export function mergeTrips(responses: NsTrip[][]): Connection[] {
  const byId = new Map<string, Connection>();
  for (const trips of responses) {
    for (const trip of trips) {
      const c = toConnection(trip);
      if (c) byId.set(c.id, c);
    }
  }
  return [...byId.values()].sort((a, b) => a.arrival - b.arrival || a.departure - b.departure);
}
