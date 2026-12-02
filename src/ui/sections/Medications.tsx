import { useEffect, useRef } from 'react';
import type { MedicationAdministration } from '../../domain/types';
import { DOSE_UNIT_SUGGESTIONS } from '../../domain/labels';
import { DateTimeField, NumberField, SelectField, TextField } from '../fields';
import { useSettings } from '../context';

/** Invoer of wijziging van één toediening; pas bij Opslaan vastgelegd. */
export function MedicationEditor({ draft, setDraft, isNew, onSave, onCancel, onDelete }: { draft: MedicationAdministration; setDraft: (m: MedicationAdministration) => void; isNew: boolean; onSave: () => void; onCancel: () => void; onDelete?: () => void }) {
  const { medicationRoutes } = useSettings();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);
  const routeOptions = [...new Set([...medicationRoutes, ...(draft.route ? [draft.route] : [])])].map((r) => ({ value: r, label: r }));
  const title = isNew ? 'Nieuwe toediening' : 'Toediening bewerken';
  return (
    <form
      ref={ref}
      className="card editor"
      aria-label={title}
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <h3>{title}</h3>
      <div className="grid">
        <DateTimeField label="Datum en tijd toediening" value={draft.at} onChange={(v) => setDraft({ ...draft, at: v })} />
        <TextField label="Medicament" value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} />
        <div className="grid two tight">
          <NumberField label="Dosis" value={draft.dose} onChange={(v) => setDraft({ ...draft, dose: v })} rules={{ min: 0 }} />
          <TextField label="Eenheid dosis" value={draft.doseUnit} onChange={(v) => setDraft({ ...draft, doseUnit: v })} list={DOSE_UNIT_SUGGESTIONS} />
        </div>
        <SelectField label="Toedieningsroute" value={draft.route} onChange={(v) => setDraft({ ...draft, route: v })} options={routeOptions} />
      </div>
      <div className="editor-actions">
        <button type="submit" className="primary">
          Toediening opslaan
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Annuleren
        </button>
        {onDelete && (
          <button type="button" className="link-button danger" onClick={onDelete}>
            Verwijderen
          </button>
        )}
      </div>
    </form>
  );
}
