import type { Connection } from '../lib/types';
import { classifyMargin, lumcArrival, marginMinutes } from '../lib/plan';
import { formatHHMM } from '../lib/time';
import { ArrowIcon } from './Icons';

interface Props {
  connections: Connection[];
  title: string;
  target: number;
  lastMileMin: number;
  hasData: boolean;
}

export function OptionsList({ connections, title, target, lastMileMin, hasData }: Props) {
  return (
    <section className="options" aria-labelledby="options-title">
      <div className="section-head">
        <h2 id="options-title">{title}</h2>
        <span className="muted small">aankomst op station of bij LUMC</span>
      </div>
      {connections.length === 0 ? (
        <p className="card muted">{hasData ? 'Geen verbindingen die in dit tijdvak aankomen.' : 'Nog geen gegevens.'}</p>
      ) : (
        <ol className="card list">
          {connections.map((c) => {
            const margin = marginMinutes(c, target, lastMileMin);
            const level = classifyMargin(margin, c.cancelled);
            return (
              <li key={c.id} className={`row level-${level}${c.cancelled ? ' cancelled' : ''}`}>
                <span className="bar" aria-hidden />
                <div className="row-times">
                  <span className="time-m">{formatHHMM(c.departure)}</span>
                  <ArrowIcon />
                  <span className="time-m">{formatHHMM(c.arrival)}</span>
                </div>
                <div className="row-meta">
                  <span>LUMC {formatHHMM(lumcArrival(c, lastMileMin))}</span>
                  <span>{c.transfers === 0 ? 'direct' : `${c.transfers}× overstap`}</span>
                  <span>{c.durationMin} min</span>
                </div>
                <div className="row-status">
                  {c.cancelled ? (
                    <span className="badge badge-niet">Geannuleerd</span>
                  ) : c.departureDelayMin > 0 || c.arrivalDelayMin > 0 ? (
                    <span className="badge badge-krap">+{Math.max(c.departureDelayMin, c.arrivalDelayMin)} min</span>
                  ) : (
                    <span className="badge">Op tijd</span>
                  )}
                  <span className={`margin-text text-${level}`}>
                    {margin >= 0 ? `${margin} min marge` : `${-margin} min te laat`}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
