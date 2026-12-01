/** Een treinverbinding, teruggebracht tot wat de app nodig heeft. Tijden in epoch ms. */
export interface Connection {
  id: string;
  /** Vertrek van het vertrekstation (actueel als bekend, anders gepland). */
  departure: number;
  plannedDeparture: number;
  /** Aankomst op het eindstation (actueel als bekend, anders gepland). */
  arrival: number;
  plannedArrival: number;
  departureTrack: string | null;
  /** True als het actuele spoor afwijkt van het geplande spoor. */
  trackChanged: boolean;
  transfers: number;
  /** Reistijd in minuten (actueel als bekend). */
  durationMin: number;
  departureDelayMin: number;
  arrivalDelayMin: number;
  /** Geannuleerd of overstap niet mogelijk: niet haalbaar. */
  cancelled: boolean;
  /** Ruwe NS-status, bv. NORMAL, CANCELLED, CHANGE_NOT_POSSIBLE, DISRUPTION. */
  status: string;
  /** Treinsoorten per deel, bv. ["Intercity", "Sprinter"]. */
  products: string[];
}

/** Subset van het NS v3 trips-antwoord die we lezen. */
export interface NsStop {
  name?: string;
  plannedDateTime?: string;
  actualDateTime?: string;
  plannedTrack?: string;
  actualTrack?: string;
}

export interface NsLeg {
  cancelled?: boolean;
  reachable?: boolean;
  origin: NsStop;
  destination: NsStop;
  product?: { shortCategoryName?: string; longCategoryName?: string; categoryCode?: string; number?: string };
}

export interface NsTrip {
  idx?: number;
  uid?: string;
  ctxRecon?: string;
  status?: string;
  transfers?: number;
  plannedDurationInMinutes?: number;
  actualDurationInMinutes?: number;
  legs: NsLeg[];
}

export interface TripsResponse {
  trips: NsTrip[];
  demo?: boolean;
}
