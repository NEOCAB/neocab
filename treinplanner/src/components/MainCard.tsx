import type { Connection } from '../lib/types';
import { classifyMargin, latestAllowedArrival, leaveHomeBy, lumcArrival, marginMinutes, type MarginLevel } from '../lib/plan';
import { formatDuration, formatHHMM } from '../lib/time';
import type { Settings } from '../lib/settings';
import { stationName } from '../lib/stations';

export const LEVEL_LABEL: Record<MarginLevel, string> = {
  ruim: 'Ruim op tijd',
  krap: 'Krap',
  niet: 'Niet haalbaar',
};

interface Props {
  connection: Connection | null;
  settings: Settings;
  target: number;
  now: number;
  hasData: boolean;
  hasError?: boolean;
}

export function MainCard({ connection, settings, target, now, hasData, hasError = false }: Props) {
  const deadline = formatHHMM(latestAllowedArrival(target, settings.marginMin));

  if (!connection) {
    return (
      <section className="card main level-niet" aria-labelledby="main-title">
        <p className="eyebrow" id="main-title">Neem deze trein</p>
        <p className="empty-title">{hasData ? 'Geen haalbare trein gevonden' : hasError ? 'Geen reisadviezen beschikbaar' : 'Nog geen gegevens'}</p>
        <p className="muted">
          {hasData
            ? `Er is geen trein die uiterlijk ${deadline} bij het LUMC aankomt. Bekijk de opties hieronder of pas de instellingen aan.`
            : hasError
              ? 'Zie de melding hierboven. De app probeert het elke minuut opnieuw.'
              : 'De reisadviezen worden geladen…'}
        </p>
      </section>
    );
  }

  const c = connection;
  const lumc = lumcArrival(c, settings.lastMileMin);
  const margin = marginMinutes(c, target, settings.lastMileMin);
  const level = classifyMargin(margin, c.cancelled);
  const leaveBy = leaveHomeBy(c, settings.homeToStationMin);
  const remaining = leaveBy - now;
  const countdownLevel: MarginLevel = remaining < 0 ? 'niet' : remaining < 5 * 60_000 ? 'krap' : 'ruim';

  return (
    <section className={`card main level-${level}`} aria-labelledby="main-title">
      <div className="main-head">
        <p className="eyebrow" id="main-title">Neem deze trein</p>
        <span className={`pill pill-${level}`}>
          <span className="dot" aria-hidden />
          {LEVEL_LABEL[level]} · {margin} min marge
        </span>
      </div>

      <div className="main-times">
        <div className="time-block">
          <span className="label">Vertrek {stationName(settings.fromStation)}</span>
          <span className="time-xl">{formatHHMM(c.departure)}</span>
          <span className="sub">
            {c.departureTrack ? (
              <span className={c.trackChanged ? 'warn-text' : undefined}>
                Spoor {c.departureTrack}
                {c.trackChanged ? ' (gewijzigd)' : ''}
              </span>
            ) : (
              'Spoor onbekend'
            )}
            {c.departureDelayMin > 0 && <span className="delay">+{c.departureDelayMin} min</span>}
          </span>
        </div>
        <div className="time-block">
          <span className="label">Aankomst {stationName(settings.toStation)}</span>
          <span className="time-l">{formatHHMM(c.arrival)}</span>
          <span className="sub">{c.arrivalDelayMin > 0 ? <span className="delay">+{c.arrivalDelayMin} min</span> : 'Op tijd'}</span>
        </div>
        <div className="time-block">
          <span className="label">Bij het LUMC</span>
          <span className="time-l">{formatHHMM(lumc)}</span>
          <span className="sub">uiterlijk {deadline}</span>
        </div>
      </div>

      <ul className="meta">
        <li>{c.transfers === 0 ? 'Geen overstap' : `${c.transfers} overstap${c.transfers > 1 ? 'pen' : ''}`}</li>
        <li>{c.durationMin} min reistijd</li>
        {c.products.length > 0 && <li>{[...new Set(c.products)].join(' + ')}</li>}
        {c.status !== 'NORMAL' && !c.cancelled && <li className="warn-text">Verstoring op de route</li>}
      </ul>

      <div className={`countdown level-${countdownLevel}`} role="timer" aria-live="off">
        <span className="label">Vertrek van huis uiterlijk {formatHHMM(leaveBy)}</span>
        <span className="countdown-value">
          {remaining < 0 ? 'Vertrekmoment verstreken' : `nog ${formatDuration(remaining)}`}
        </span>
        <span className="sub">
          {settings.homeToStationMin} min van {settings.postcode}
          {settings.houseNumber ? ` ${settings.houseNumber}` : ''} naar het station
        </span>
      </div>
    </section>
  );
}
