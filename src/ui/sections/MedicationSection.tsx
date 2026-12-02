import { useState } from 'react';
import type { Infusion, MedicationAdministration } from '../../domain/types';
import { newMedication } from '../../domain/factory';
import { formatInstant } from '../../domain/time';
import { medicationInfusionTable } from '../../report/buildReport';
import { DataTable, TimeStamp } from '../DataTable';
import { EditIcon } from '../icons';
import { AddMenu, Section } from '../fields';
import { useSettings } from '../context';
import { useConfirm } from '../confirm';
import { InfusionCard, NewInfusionForm } from './Infusions';
import { MedicationEditor } from './Medications';
import type { SectionProps } from './BasicSections';

/** Medicatie en infusen in één tabel (op tijd); een regel opent de toediening of het infuus. */
export function MedicationSection({ t, update }: SectionProps) {
  const { timeZone } = useSettings();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<MedicationAdministration | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [addingInfusion, setAddingInfusion] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { table, rows } = medicationInfusionTable(t.medications, t.infusions, timeZone);
  const open = t.infusions.find((i) => i.id === openId) ?? null;
  const busy = !!draft || addingInfusion || !!open;

  const saveMed = () => {
    if (!draft) return;
    update((x) => ({ ...x, medications: x.medications.some((m) => m.id === draft.id) ? x.medications.map((m) => (m.id === draft.id ? draft : m)) : [...x.medications, draft] }));
    setDraft(null);
  };
  const removeMed = async (m: MedicationAdministration) => {
    if (await confirm(`Toediening ${m.name || ''} van ${formatInstant(m.at, timeZone) || 'onbekend tijdstip'} verwijderen?`)) {
      update((x) => ({ ...x, medications: x.medications.filter((y) => y.id !== m.id) }));
      setDraft(null);
    }
  };
  const setInf = (i: Infusion) => update((x) => ({ ...x, infusions: x.infusions.map((y) => (y.id === i.id ? i : y)) }));

  return (
    <Section
      id="smed"
      title="Medicatie en infusen"
      actions={
        !busy && (
          <AddMenu
            label="Toevoegen"
            options={[
              { value: 'med', label: 'Toediening' },
              { value: 'inf', label: 'Infuus' },
            ]}
            onPick={(v) => {
              if (v === 'med') {
                setDraft(newMedication(timeZone));
                setIsNew(true);
              } else setAddingInfusion(true);
            }}
          />
        )
      }
    >
      {draft && <MedicationEditor key={draft.id} draft={draft} setDraft={setDraft} isNew={isNew} onSave={saveMed} onCancel={() => setDraft(null)} onDelete={isNew ? undefined : () => void removeMed(draft)} />}
      {addingInfusion && (
        <NewInfusionForm
          onCancel={() => setAddingInfusion(false)}
          onStart={(i) => {
            update((x) => ({ ...x, infusions: [...x.infusions, i] }));
            setAddingInfusion(false);
          }}
        />
      )}
      {open && (
        <div className="list">
          <InfusionCard
            key={open.id}
            inf={open}
            onChange={setInf}
            onClose={() => setOpenId(null)}
            onDelete={() => {
              void confirm(`Infuus ${open.name || ''} met de volledige snelheidshistorie verwijderen?`).then((ok) => {
                if (!ok) return;
                update((x) => ({ ...x, infusions: x.infusions.filter((y) => y.id !== open.id) }));
                setOpenId(null);
              });
            }}
          />
        </div>
      )}
      {rows.length === 0 ? (
        !busy && <p className="muted">Nog geen toedieningen of infusen geregistreerd.</p>
      ) : (
        <DataTable
          table={table}
          caption="Medicatie en infusen: één regel per toediening of infuus"
          rowClassName={(r) => ((rows[r].kind === 'inf' ? openId === rows[r].item.id : !!draft && !isNew && draft.id === rows[r].item.id) ? 'editing' : '')}
          renderKeyCell={(r, v) => {
            const row = rows[r];
            const label = row.kind === 'inf' ? `Infuus ${row.item.name || ''} van ${formatInstant(row.item.startAt, timeZone) || 'onbekend tijdstip'} openen` : `Toediening ${row.item.name || ''} van ${formatInstant(row.item.at, timeZone) || 'onbekend tijdstip'} bewerken`;
            return (
              <button
                type="button"
                className="row-edit"
                aria-label={label}
                onClick={() => {
                  if (row.kind === 'inf') {
                    setOpenId(row.item.id);
                    setDraft(null);
                    setAddingInfusion(false);
                  } else {
                    setDraft({ ...row.item });
                    setIsNew(false);
                    setOpenId(null);
                    setAddingInfusion(false);
                  }
                }}
              >
                <TimeStamp value={v} />
                <span className="edit-icon"><EditIcon /></span>
              </button>
            );
          }}
        />
      )}
    </Section>
  );
}
