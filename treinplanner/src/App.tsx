import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MainCard } from './components/MainCard';
import { OptionsList } from './components/OptionsList';
import { SettingsPanel } from './components/SettingsPanel';
import { GearIcon, RefreshIcon } from './components/Icons';
import { FetchError, fetchConnections, loadLastResult, saveLastResult, type FetchResult } from './lib/api';
import { filterWindow, optionsWindow, selectMainConnection } from './lib/plan';
import { loadSettings, saveSettings, type Settings } from './lib/settings';
import { stationName } from './lib/stations';
import { addDays, amsterdamDate, amsterdamEpoch, formatDayLabel, formatHHMM } from './lib/time';

const REFRESH_MS = 60_000;

interface LoadError {
  kind: 'offline' | 'api';
  message: string;
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [date, setDate] = useState(() => amsterdamDate());
  const [view, setView] = useState<'main' | 'settings'>('main');
  const [data, setData] = useState<FetchResult | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Thema toepassen.
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Klok voor de countdown.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const target = useMemo(() => amsterdamEpoch(date, settings.targetArrival), [date, settings.targetArrival]);
  const plan = useMemo(
    () => ({ target, marginMin: settings.marginMin, lastMileMin: settings.lastMileMin }),
    [target, settings.marginMin, settings.lastMileMin],
  );
  const queryKey = [settings.fromStation, settings.toStation, date, settings.targetArrival, settings.marginMin, settings.lastMileMin].join('|');

  const abortRef = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    try {
      const result = await fetchConnections(settings.fromStation, settings.toStation, plan, ctrl.signal);
      setData(result);
      setError(null);
      saveLastResult(queryKey, result);
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setError(
        e instanceof FetchError
          ? { kind: e.kind, message: e.message }
          : { kind: 'api', message: 'Er ging iets mis bij het ophalen van de reisadviezen.' },
      );
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }, [settings.fromStation, settings.toStation, plan, queryKey]);

  // Bij elke nieuwe zoekvraag: eerst de laatst bekende gegevens tonen, dan verversen.
  useEffect(() => {
    setData(loadLastResult(queryKey));
    setError(null);
    load();
    const id = setInterval(load, REFRESH_MS);
    const onOnline = () => load();
    const onOffline = () => setError({ kind: 'offline', message: 'Geen internetverbinding.' });
    const onVisible = () => document.visibilityState === 'visible' && load();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      abortRef.current?.abort();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [queryKey, load]);

  const connections = data?.connections ?? [];
  const main = useMemo(() => selectMainConnection(connections, plan), [connections, plan]);
  const windowList = useMemo(
    () => filterWindow(connections, { ...optionsWindow(target), lastMileMin: settings.lastMileMin }),
    [connections, target, settings.lastMileMin],
  );
  const { windowStart, windowEnd } = optionsWindow(target);
  const today = amsterdamDate(now);
  const windowPassed = date === today && now > windowEnd;

  if (view === 'settings') {
    return (
      <main className="app">
        <SettingsPanel
          settings={settings}
          onCancel={() => setView('main')}
          onSave={(s) => {
            setSettings(s);
            saveSettings(s);
            setView('main');
          }}
        />
      </main>
    );
  }

  return (
    <main className="app">
      <header className="top">
        <div>
          <h1>Naar het LUMC</h1>
          <p className="muted">
            {stationName(settings.fromStation)} → {stationName(settings.toStation)} · aankomst {settings.targetArrival}
          </p>
        </div>
        <button className="icon-btn" onClick={() => setView('settings')} aria-label="Instellingen">
          <GearIcon />
        </button>
      </header>

      <div className="toolbar">
        <div className="date-picker">
          <button className={`chip${date === today ? ' on' : ''}`} onClick={() => setDate(today)}>
            Vandaag
          </button>
          <button className={`chip${date === addDays(today, 1) ? ' on' : ''}`} onClick={() => setDate(addDays(today, 1))}>
            Morgen
          </button>
          <label className="date-input">
            <span className="sr-only">Datum</span>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
        </div>
        <button className="refresh" onClick={load} disabled={loading} aria-label="Nu verversen">
          <span className={loading ? 'spin' : undefined}>
            <RefreshIcon />
          </span>
          <span>{data ? `Bijgewerkt om ${formatHHMM(data.fetchedAt)}` : loading ? 'Laden…' : 'Niet bijgewerkt'}</span>
        </button>
      </div>

      {data?.demo && <p className="banner info">Demomodus: dit zijn voorbeeldgegevens, geen actuele NS-reisinformatie.</p>}
      {error && (
        <p className={`banner ${data ? 'warn' : 'error'}`} role="alert">
          {error.kind === 'offline' ? 'Geen internetverbinding. ' : `${error.message} `}
          {data
            ? `Je ziet de laatst bekende gegevens van ${formatHHMM(data.fetchedAt)}; die kunnen verouderd zijn.`
            : error.kind === 'offline'
              ? 'Er zijn nog geen opgeslagen gegevens voor deze reis.'
              : ''}
        </p>
      )}
      {windowPassed && (
        <p className="banner info">
          Het tijdvak voor vandaag is voorbij.{' '}
          <button className="link" onClick={() => setDate(addDays(today, 1))}>
            Bekijk morgen
          </button>
        </p>
      )}

      <p className="date-label">{formatDayLabel(date)}</p>

      <MainCard connection={main} settings={settings} target={target} now={now} hasData={Boolean(data)} hasError={Boolean(error)} />

      <OptionsList
        connections={windowList}
        title={`Opties ${formatHHMM(windowStart)}–${formatHHMM(windowEnd)}`}
        target={target}
        lastMileMin={settings.lastMileMin}
        hasData={Boolean(data)}
      />

      <footer className="muted small foot">
        Bron: NS Reisinformatie API. Ververst elke minuut. Groen = ruim op tijd, oranje = minder dan 5 min marge, rood = niet
        haalbaar.
      </footer>
    </main>
  );
}
