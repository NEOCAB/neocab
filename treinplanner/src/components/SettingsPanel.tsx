import { useState, type FormEvent } from 'react';
import {
  DEFAULT_SETTINGS,
  isStationCode,
  isValidPostcode,
  normalizePostcode,
  sanitizeSettings,
  type Settings,
  type Theme,
} from '../lib/settings';
import { STATIONS } from '../lib/stations';
import { parseHHMM } from '../lib/time';
import { BackIcon } from './Icons';

interface Props {
  settings: Settings;
  onSave: (s: Settings) => void;
  onCancel: () => void;
}

type Draft = Record<keyof Settings, string>;

const toDraft = (s: Settings): Draft => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)])) as Draft;

export function SettingsPanel({ settings, onSave, onCancel }: Props) {
  const [d, setD] = useState<Draft>(() => toDraft(settings));
  const [errors, setErrors] = useState<Partial<Record<keyof Settings, string>>>({});
  const set = (k: keyof Settings) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!isValidPostcode(d.postcode)) errs.postcode = 'Vul een postcode in zoals 1814 DR.';
    if (!isStationCode(d.fromStation.trim())) errs.fromStation = 'Vul een stationscode in, bv. AMR.';
    if (!isStationCode(d.toStation.trim())) errs.toStation = 'Vul een stationscode in, bv. LEDN.';
    if (parseHHMM(d.targetArrival) === null) errs.targetArrival = 'Gebruik UU:MM, bv. 08:00.';
    for (const k of ['marginMin', 'lastMileMin', 'homeToStationMin'] as const) {
      const n = Number(d[k]);
      if (d[k].trim() === '' || !Number.isInteger(n) || n < 0 || n > 120) errs[k] = 'Hele minuten, 0 t/m 120.';
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    onSave(
      sanitizeSettings({
        postcode: normalizePostcode(d.postcode),
        houseNumber: d.houseNumber.trim(),
        fromStation: d.fromStation.trim().toUpperCase(),
        toStation: d.toStation.trim().toUpperCase(),
        targetArrival: d.targetArrival,
        marginMin: Number(d.marginMin),
        lastMileMin: Number(d.lastMileMin),
        homeToStationMin: Number(d.homeToStationMin),
        theme: d.theme as Theme,
      }),
    );
  }

  const field = (k: keyof Settings, label: string, input: React.ReactNode, hint?: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      {input}
      {errors[k] ? <span className="field-error">{errors[k]}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );

  return (
    <form className="settings" onSubmit={submit} noValidate>
      <div className="settings-head">
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Terug zonder opslaan">
          <BackIcon />
        </button>
        <h2>Instellingen</h2>
      </div>

      <fieldset className="card">
        <legend>Thuis</legend>
        <div className="grid-2">
          {field('postcode', 'Postcode', <input value={d.postcode} onChange={set('postcode')} autoComplete="postal-code" />)}
          {field('houseNumber', 'Huisnummer', <input value={d.houseNumber} onChange={set('houseNumber')} inputMode="text" placeholder="bv. 12" />)}
        </div>
        {field(
          'homeToStationMin',
          'Van huis naar het station (min)',
          <input type="number" min={0} max={120} inputMode="numeric" value={d.homeToStationMin} onChange={set('homeToStationMin')} />,
          'Wordt gebruikt voor het moment dat je uiterlijk van huis moet.',
        )}
      </fieldset>

      <fieldset className="card">
        <legend>Reis</legend>
        <datalist id="stations">
          {STATIONS.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </datalist>
        <div className="grid-2">
          {field('fromStation', 'Vertrekstation', <input list="stations" value={d.fromStation} onChange={set('fromStation')} autoCapitalize="characters" />, 'NS-code, bv. AMR')}
          {field('toStation', 'Eindstation', <input list="stations" value={d.toStation} onChange={set('toStation')} autoCapitalize="characters" />, 'NS-code, bv. LEDN')}
        </div>
        {field(
          'lastMileMin',
          'Van het station naar het LUMC (min)',
          <input type="number" min={0} max={120} inputMode="numeric" value={d.lastMileMin} onChange={set('lastMileMin')} />,
        )}
      </fieldset>

      <fieldset className="card">
        <legend>Aankomst</legend>
        <div className="grid-2">
          {field('targetArrival', 'Doelaankomst LUMC', <input type="time" value={d.targetArrival} onChange={set('targetArrival')} />)}
          {field('marginMin', 'Veiligheidsmarge (min)', <input type="number" min={0} max={60} inputMode="numeric" value={d.marginMin} onChange={set('marginMin')} />)}
        </div>
      </fieldset>

      <fieldset className="card">
        <legend>Weergave</legend>
        <div className="segmented" role="radiogroup" aria-label="Thema">
          {(
            [
              ['system', 'Systeem'],
              ['light', 'Licht'],
              ['dark', 'Donker'],
            ] as const
          ).map(([v, l]) => (
            <label key={v} className={d.theme === v ? 'on' : undefined}>
              <input type="radio" name="theme" value={v} checked={d.theme === v} onChange={set('theme')} />
              {l}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="actions">
        <button type="submit" className="btn primary">
          Opslaan
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>
          Annuleren
        </button>
        <span className="spacer" />
        <button type="button" className="btn link-btn" onClick={() => setD(toDraft({ ...DEFAULT_SETTINGS, theme: d.theme as Theme }))}>
          Standaardwaarden herstellen
        </button>
      </div>
      <p className="muted small">Instellingen worden alleen in deze browser bewaard.</p>
    </form>
  );
}
