import type { AbcdKey, AbcdNotes, Asphyxia, BloodGasCord, ChecklistStatus, ThompsonScore, Transport } from '../../domain/types';
import { ASPHYXIA_CRITERIA, ASPHYXIA_GAS_NOTE, type AsphyxiaCriterion } from '../../domain/asphyxia';
import { THOMPSON_ITEMS, THOMPSON_KEYS, THOMPSON_MAX, thompsonTotal } from '../../domain/thompson';
import { ABCD_KEYS, CHECKLIST_KEYS } from '../../domain/types';
import { abcdToText, textToAbcd } from '../../domain/abcdText';
import {
  CHECKLIST_LABELS,
  CORTICO_OPTIONS,
  DECISION_OPTIONS,
  URGENCY_OPTIONS,
  VITAMIN_K_OPTIONS,
  YES_NO_UNKNOWN_OPTIONS,
} from '../../domain/labels';
import { ageInHoursIfYoung, correctedAge, transportDate } from '../../domain/calc';
import { useEffect, useState, type ReactNode } from 'react';
import { ComboField, DateField, DateTimeField, GestationField, NumberField, Section, Segmented, TextArea, TextField, TimeField, TimepointField } from '../fields';
import { hospitalOptions, matchesHospital } from '../../domain/hospitals';
import { CallIcon } from '../icons';
import { useAnonymous, useSettings, useTimeZone } from '../context';

export type Update = (fn: (t: Transport) => Transport) => void;
export interface SectionProps {
  t: Transport;
  update: Update;
}

export function ChildSection({ t, update }: SectionProps) {
  const tz = useTimeZone();
  const c = t.child;
  const set = <K extends keyof Transport['child']>(k: K, v: Transport['child'][K]) => update((x) => ({ ...x, child: { ...x.child, [k]: v } }));
  const td = transportDate(t, tz);
  const ca = correctedAge(c, td);
  const now = useNow();
  const young = ageInHoursIfYoung(c, now, tz);
  // Persoonlijk apparaat: geen naam en patiëntnummer (anoniem); de geboortedatum blijft.
  const anonymous = useAnonymous();
  const anonHint = 'Niet invullen op een persoonlijk apparaat';
  return (
    <Section id="s1" title="Basisgegevens kind" intro={anonymous ? 'Persoonlijk apparaat: dit transport wordt anoniem vastgelegd, zonder naam en patiëntnummer.' : undefined}>
      {/* Acht velden: 2 kolommen × 4 rijen (smal) of 4 kolommen × 2 rijen (breed). */}
      <div className="grid basis-grid">
        <TextField label="Naam kind" value={anonymous ? '' : c.name} onChange={(v) => set('name', v)} disabled={anonymous} placeholder={anonymous ? 'Anoniem' : undefined} hint={anonymous ? anonHint : undefined} />
        <TextField
          label="Patiëntnummer"
          value={anonymous ? '' : c.patientNumber}
          onChange={(v) => set('patientNumber', v)}
          inputMode="numeric"
          disabled={anonymous}
          placeholder={anonymous ? 'Anoniem' : undefined}
          hint={anonymous ? anonHint : undefined}
        />
        <DateField label="Geboortedatum" value={c.birthDate} onChange={(v) => set('birthDate', v)} />
        <TimeField label="Geboortetijd" value={c.birthTime} onChange={(v) => set('birthTime', v)} />
        <GestationField
          label="Amenorroeduur"
          weeks={c.gestationalAgeWeeks}
          days={c.gestationalAgeDays}
          onChange={(w, d) => update((x) => ({ ...x, child: { ...x.child, gestationalAgeWeeks: w, gestationalAgeDays: d } }))}
        />
        <div className="field">
          <span className="field-label" id="corrected-age-label">
            Gecorrigeerde leeftijd
          </span>
          <output className="computed computed-value" aria-labelledby="corrected-age-label" aria-live="polite">
            {ca ? (
              <>
                <span className="computed-hours">{`${ca.weeks}+${ca.days} wk · dag ${ca.postnatalDay}`}</span>
                {young && (
                  <>
                    {' '}
                    <span className="computed-hours">{`· ${young.hours} u ${young.minutes} min`}</span>
                  </>
                )}
              </>
            ) : (
              '—'
            )}
          </output>
        </div>
        <NumberField label="Geboortegewicht" value={c.birthWeightGram} onChange={(v) => set('birthWeightGram', v)} unit="g" rules={{ min: 0, max: 7000 }} />
        <NumberField label="Huidig gewicht" value={c.currentWeightGram} onChange={(v) => set('currentWeightGram', v)} unit="g" rules={{ min: 0, max: 7000 }} />
      </div>
    </Section>
  );
}

/** Huidige tijd, elke 30 seconden bijgewerkt (voor de leeftijd in uren en minuten). */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const h = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(h);
  }, []);
  return now;
}

export function ReferralSection({ t, update }: SectionProps) {
  // Keuzelijst ziekenhuislocaties met kinderafdeling/neonatologie (aan te passen via Instellingen); vrije tekst blijft mogelijk.
  const hospitals = hospitalOptions(useSettings().hospitals).map((h) => ({ label: h.label, badge: h.nicu ? 'NICU' : undefined }));
  const matchHospital = (o: { label: string; badge?: string }, q: string) => matchesHospital({ label: o.label, nicu: !!o.badge }, q);
  const r = t.referral;
  const set = <K extends keyof Transport['referral']>(k: K, v: Transport['referral'][K]) => update((x) => ({ ...x, referral: { ...x.referral, [k]: v } }));
  const tel = r.referrerPhone.replace(/[^\d+]/g, '');
  return (
    <Section id="s2" title="Herkomst en bestemming">
      <div className="grid">
        <TimepointField label="Verwijzing" value={r.referredAt} onChange={(v) => set('referredAt', v)} />
      </div>
      {/* Verwijzer boven ontvanger, direct in te vullen; twee kolommen op een breed scherm. */}
      <div className="party-rows">
        <div className="party-row">
          <ComboField label="Verwijzend ziekenhuis" value={r.referringHospital} onChange={(v) => set('referringHospital', v)} options={hospitals} matches={matchHospital} />
          <TextField label="Verwijzende afdeling" value={r.referringDepartment} onChange={(v) => set('referringDepartment', v)} />
          <TextField label="Naam verwijzer" value={r.referrerName} onChange={(v) => set('referrerName', v)} />
          <div className="phone-row">
            <TextField label="Telefoonnummer verwijzer" type="tel" value={r.referrerPhone} onChange={(v) => set('referrerPhone', v)} />
            {tel && (
              <a className="button secondary icon-button call-button" href={`tel:${tel}`} aria-label={`Verwijzer bellen (${r.referrerPhone})`} title="Bellen">
                <CallIcon />
              </a>
            )}
          </div>
        </div>
        <div className="party-row">
          <ComboField label="Ontvangend ziekenhuis" value={r.receivingHospital} onChange={(v) => set('receivingHospital', v)} options={hospitals} matches={matchHospital} />
          <TextField label="Ontvangende afdeling" value={r.receivingDepartment} onChange={(v) => set('receivingDepartment', v)} />
        </div>
      </div>
      <Segmented legend="Urgentie" value={r.urgency} onChange={(v) => set('urgency', v)} options={URGENCY_OPTIONS} />
      <h3 className="subsection-title">Reden van overplaatsing</h3>
      {/* Vaste reden; bij therapeutische hypothermie verschijnen bij Verwijzing (onder Disability) asfyxie en Thompsonscore. */}
      <div className="reason-options">
        <label className="check-setting">
          <input type="checkbox" checked={r.therapeuticHypothermia} onChange={(e) => set('therapeuticHypothermia', e.target.checked)} />
          <span>Therapeutische hypothermie</span>
        </label>
      </div>
      <TextArea label={<span className="sr-only">Reden van overplaatsing</span>} value={r.reason} onChange={(v) => set('reason', v)} />
    </Section>
  );
}

function CordGas({ legend, value, onChange }: { legend: string; value: BloodGasCord; onChange: (v: BloodGasCord) => void }) {
  return (
    <fieldset className="subgroup">
      <legend>{legend}</legend>
      <div className="grid three">
        <NumberField label="pH" value={value.ph} onChange={(v) => onChange({ ...value, ph: v })} rules={{ min: 0 }} />
        {/* Eenheid in het label, zodat beide bloedgassen naast elkaar passen. */}
        <NumberField label="BE (mmol/L)" value={value.be} onChange={(v) => onChange({ ...value, be: v })} />
        <NumberField label="Lactaat (mmol/L)" value={value.lactate} onChange={(v) => onChange({ ...value, lactate: v })} rules={{ min: 0 }} />
      </div>
    </fieldset>
  );
}

function BirthFields({ t, update }: SectionProps) {
  const b = t.birth;
  const set = <K extends keyof Transport['birth']>(k: K, v: Transport['birth'][K]) => update((x) => ({ ...x, birth: { ...x.birth, [k]: v } }));
  const apgar = { min: 0, max: 10, integer: true };
  return (
    <>
      <h3 className="subsection-title">Zwangerschap en geboorte</h3>
      <TextArea label="Maternale en antenatale voorgeschiedenis" value={b.maternalHistory} onChange={(v) => set('maternalHistory', v)} />
      {/* Naast elkaar waar het past; nogmaals tikken op de gekozen optie wist de keuze. */}
      <div className="segmented-pair">
        <Segmented legend="Antenatale corticosteroïden" value={b.antenatalCorticosteroids} onChange={(v) => set('antenatalCorticosteroids', v)} options={CORTICO_OPTIONS} />
        <Segmented legend="Antenataal magnesiumsulfaat" value={b.antenatalMagnesium} onChange={(v) => set('antenatalMagnesium', v)} options={YES_NO_UNKNOWN_OPTIONS} />
      </div>
      <TextArea label="Reanimatie bij geboorte" value={b.resuscitation} onChange={(v) => set('resuscitation', v)} />
      <fieldset className="group">
        <legend>Apgarscores</legend>
        <div className="grid three">
          <NumberField label="1 minuut" value={b.apgar1} onChange={(v) => set('apgar1', v)} rules={apgar} />
          <NumberField label="5 minuten" value={b.apgar5} onChange={(v) => set('apgar5', v)} rules={apgar} />
          <NumberField label="10 minuten" value={b.apgar10} onChange={(v) => set('apgar10', v)} rules={apgar} />
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Navelstrengbloedgas</legend>
        <div className="cord-pair">
          <CordGas legend="Arterieel" value={b.cordArterial} onChange={(v) => set('cordArterial', v)} />
          <CordGas legend="Veneus" value={b.cordVenous} onChange={(v) => set('cordVenous', v)} />
        </div>
      </fieldset>
      <Segmented legend="Vitamine K" value={b.vitaminK} onChange={(v) => set('vitaminK', v)} options={VITAMIN_K_OPTIONS} />
    </>
  );
}

/** Negen klinische kopjes (Airway … Infection); `after` voegt extra velden direct onder een kopje in (bijv. laatste voeding). */
function AbcdFields({ notes, onChange, after, label = 'ABCD-beoordeling' }: { notes: AbcdNotes; onChange: (n: AbcdNotes) => void; after?: Partial<Record<AbcdKey, ReactNode>>; label?: string }) {
  // Eén tekstvak met de letters al ingevuld; per letter wordt de tekst apart bewaard. Extra onderdelen (hypothermie, laatste voeding) staan eronder.
  const [text, setText] = useState(() => abcdToText(notes));
  useEffect(() => {
    // Bij een wijziging van buitenaf (ander concept, import) het vak bijwerken; niet tijdens typen.
    if (abcdToText(textToAbcd(text)) !== abcdToText(notes)) setText(abcdToText(notes));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);
  return (
    <div className="abcd">
      <TextArea
        label={label}
        className="abcd-single"
        rows={9}
        value={text}
        onChange={(v) => {
          setText(v);
          onChange(textToAbcd(v));
        }}
      />
      {ABCD_KEYS.map((k) => after?.[k] && <div key={k} className="abcd-extra">{after[k]}</div>)}
    </div>
  );
}

/** Perinatale asfyxie (bij reden van overplaatsing "Therapeutische hypothermie"): criteria uit het protocol om aan te vinken. */
function AsphyxiaFields({ value, onChange }: { value: Asphyxia; onChange: (v: Asphyxia) => void }) {
  const toggle = (k: AsphyxiaCriterion, on: boolean) => onChange({ ...value, criteria: on ? [...value.criteria.filter((c) => c !== k), k] : value.criteria.filter((c) => c !== k) });
  return (
    <>
      <h4 className="hypothermia-subtitle">Perinatale asfyxie</h4>
      <fieldset className="group asphyxia-criteria">
        <legend>Criteria (minimaal één)</legend>
        {ASPHYXIA_CRITERIA.map((c) => (
          <label key={c.key} className="check-setting">
            <input type="checkbox" checked={value.criteria.includes(c.key)} onChange={(e) => toggle(c.key, e.target.checked)} />
            <span>{c.label}</span>
          </label>
        ))}
        <p className="muted small-print">{ASPHYXIA_GAS_NOTE}</p>
      </fieldset>
    </>
  );
}

/** Thompsonscore (bij reden van overplaatsing "Therapeutische hypothermie"): per onderdeel een keuze, totaal automatisch. */
/** Afbreekpunten (zacht afbreekstreepje) voor lange woorden in de smalle Thompsontabel op een telefoon. */
const SOFT_HYPHENS: Record<string, string> = {
  hypertonie: 'hyper\u00adtonie',
  hypotonie: 'hypo\u00adtonie',
  hyperalert: 'hyper\u00adalert',
  lethargisch: 'lethar\u00adgisch',
  comateus: 'coma\u00adteus',
  fietsbewegingen: 'fiets\u00adbewe\u00adgingen',
  decerebratie: 'decere\u00adbratie',
  afgezwakt: 'afge\u00adzwakt',
  hyperventilatie: 'hyper\u00adventilatie',
  beademing: 'beade\u00adming',
  gespannen: 'ge\u00adspannen',
  normaal: 'nor\u00admaal',
  Verschijnsel: 'Ver\u00adschijnsel',
  Bewustzijn: 'Bewust\u00adzijn',
  Ademhaling: 'Adem\u00adhaling',
  Convulsies: 'Convul\u00adsies',
  Grijpreflex: 'Grijp\u00adreflex',
  Zuigreflex: 'Zuig\u00adreflex',
};
const hyphenate = (text: string) => text.replace(/\p{L}+/gu, (w) => SOFT_HYPHENS[w] ?? w);

function ThompsonFields({ value, onChange }: { value: ThompsonScore; onChange: (v: ThompsonScore) => void }) {
  const { total, filled, complete } = thompsonTotal(value.scores);
  return (
    <>
      <h4 className="hypothermia-subtitle">Thompson Score</h4>
      <DateTimeField label="Tijdstip score" value={value.at} onChange={(v) => onChange({ ...value, at: v })} />
      {/* Tabel zoals in het protocol: per verschijnsel één rij, per score een kolom met een rond keuzerondje. */}
      <div className="thompson">
        <table className="thompson-table">
          <caption className="sr-only">Thompson Score: kies per verschijnsel één score</caption>
          <thead>
            <tr>
              <th scope="col">{hyphenate('Verschijnsel')}</th>
              {[0, 1, 2, 3].map((i) => (
                <th key={i} scope="col">
                  {i}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {THOMPSON_ITEMS.map((item) => {
              const v = value.scores[item.key];
              return (
                <tr key={item.key}>
                  <th scope="row">{hyphenate(item.label)}</th>
                  {[0, 1, 2, 3].map((i) => {
                    const text = item.options[i];
                    if (text === undefined) return <td key={i} />;
                    return (
                      <td key={i} className={v === i ? 'checked' : undefined}>
                        <label>
                          <input type="radio" name={`thompson-${item.key}`} checked={v === i} aria-label={`${item.label} ${i}: ${text}`} onChange={() => onChange({ ...value, scores: { ...value.scores, [item.key]: i } })} onClick={v === i ? () => onChange({ ...value, scores: { ...value.scores, [item.key]: null } }) : undefined} />
                          <span>{hyphenate(text)}</span>
                        </label>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="thompson-total" role="status" aria-live="polite">
        <span>Totale score</span>
        <strong>{filled ? `${total} / ${THOMPSON_MAX}` : '—'}</strong>
        {filled > 0 && !complete && <span className="muted">{`${filled} van ${THOMPSON_KEYS.length} onderdelen ingevuld`}</span>}
      </div>
    </>
  );
}

/** Verwijzing: zwangerschap en geboorte, en de toestand bij verwijzing, in één sectie. */
export function ReferralInfoSection(props: SectionProps) {
  const { t, update } = props;
  const rc = t.referralCondition;
  const d = rc.decision;
  const setDecision = (patch: Partial<typeof d>) => update((x) => ({ ...x, referralCondition: { ...x.referralCondition, decision: { ...x.referralCondition.decision, ...patch } } }));
  return (
    <Section id="s3" title="Verwijzing">
      <div className="grid">
        <TextField label="DD neonatoloog/fellow" value={d.dutyNeonatologist} onChange={(v) => setDecision({ dutyNeonatologist: v })} />
        <TextField label="DD arts-assistent/PA" value={d.dutyResident} onChange={(v) => setDecision({ dutyResident: v })} />
      </div>
      <BirthFields {...props} />
      <h3 className="subsection-title">Toestand bij verwijzing</h3>
      <AbcdFields
        notes={rc.notes}
        onChange={(n) => update((x) => ({ ...x, referralCondition: { ...x.referralCondition, notes: n } }))}
        after={{
          // Alleen bij reden van overplaatsing "Therapeutische hypothermie": asfyxie en Thompsonscore onder Disability.
          disability: t.referral.therapeuticHypothermia && (
            <section className="hypothermia-panel" aria-label="Therapeutische hypothermie">
              <AsphyxiaFields value={rc.asphyxia} onChange={(v) => update((x) => ({ ...x, referralCondition: { ...x.referralCondition, asphyxia: v } }))} />
              <ThompsonFields value={rc.thompson} onChange={(v) => update((x) => ({ ...x, referralCondition: { ...x.referralCondition, thompson: v } }))} />
            </section>
          ),
        }}
      />
      <h3 className="subsection-title">Advies</h3>
      <TextArea label="Advies bij verwijzing" value={rc.advice} onChange={(v) => update((x) => ({ ...x, referralCondition: { ...x.referralCondition, advice: v } }))} />
      <div className="decision-checks">
        {([['discuss', 'Bespreken'], ['placenta', 'Placenta meenemen voor PA'], ['xrayBurn', 'Röntgenfoto’s branden'], ['maternalCrossmatch', 'Kruisbloed van moeder']] as const).map(([k, label]) => (
          <label key={k} className="check-setting">
            <input type="checkbox" checked={d[k]} onChange={(e) => setDecision({ [k]: e.target.checked })} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <Segmented legend="Heeft de verwijzer de aanbevelingen begrepen?" value={d.adviceUnderstood} onChange={(v) => setDecision({ adviceUnderstood: v })} options={YES_NO_UNKNOWN_OPTIONS} />
      <h3 className="subsection-title">Besluit</h3>
      <Segmented legend="Besluit tot transport" value={d.outcome} onChange={(v) => setDecision({ outcome: v })} options={DECISION_OPTIONS} />
      {(d.outcome === 'geen_transport' || d.outcome === 'ander_centrum') && (
        <TextField label={d.outcome === 'geen_transport' ? 'Geen transport omdat…' : 'Transport naar centrum'} value={d.note} onChange={(v) => setDecision({ note: v })} />
      )}
    </Section>
  );
}

export function DispatchSection({ t, update }: SectionProps) {
  const d = t.dispatch;
  const set = <K extends keyof Transport['dispatch']>(k: K, v: Transport['dispatch'][K]) => update((x) => ({ ...x, dispatch: { ...x.dispatch, [k]: v } }));
  return (
    <Section id="sdispatch" title="Dispatch">
      {/* Twee tijdstippen naast elkaar op het grid; op een telefoon onder elkaar. Het hele verloop staat in het overzicht (zijbalk of balk onderaan). */}
      <div className="grid">
        <TimepointField label="Ambulance gebeld" value={d.ambulanceCalledAt} onChange={(v) => set('ambulanceCalledAt', v)} />
        <TimepointField label="Vertrek team" value={d.departedWithAmbulanceAt} onChange={(v) => set('departedWithAmbulanceAt', v)} />
      </div>
      <h3 className="subsection-title">Transportteam</h3>
      <div className="grid">
        <TextField label="Arts/PA" value={d.teamDoctor} onChange={(v) => set('teamDoctor', v)} />
        <TextField label="Verpleegkundige 1" value={d.nurse1} onChange={(v) => set('nurse1', v)} />
        <TextField label="Verpleegkundige 2" value={d.nurse2} onChange={(v) => set('nurse2', v)} />
      </div>
    </Section>
  );
}

export function TeamAssessmentSection({ t, update }: SectionProps) {
  const a = t.teamAssessment;
  const set = <K extends keyof Transport['teamAssessment']>(k: K, v: Transport['teamAssessment'][K]) => update((x) => ({ ...x, teamAssessment: { ...x.teamAssessment, [k]: v } }));
  return (
    <Section id="s5" title="Stabilisatie">
      <div className="grid">
        <TimepointField label="Aankomst bij kind" value={a.arrivedAt} onChange={(v) => set('arrivedAt', v)} />
      </div>
      <AbcdFields notes={a.notes} onChange={(n) => set('notes', n)} after={{ gastrointestinal: <TimepointField label="Laatste voeding" shield={false} value={a.lastFeedAt} onChange={(v) => set('lastFeedAt', v)} /> }} />
      <hr className="subsection-rule" />
      <TextField label="Werkdiagnose" value={a.workingDiagnosis} onChange={(v) => set('workingDiagnosis', v)} />
      <TextArea label="Stabilisatieplan" value={a.stabilisationPlan} onChange={(v) => set('stabilisationPlan', v)} />
    </Section>
  );
}

export function ParentsSection({ t, update }: SectionProps) {
  return (
    <Section id="s12" title="Gezin">
      <TextArea label="Gezin" value={t.parentsAndFamily} onChange={(v) => update((x) => ({ ...x, parentsAndFamily: v }))} rows={4} />
      <div className="grid two phones">
        <TextField label="Telefoonnummer moeder" type="tel" value={t.motherPhone} onChange={(v) => update((x) => ({ ...x, motherPhone: v }))} />
        <TextField label="Telefoonnummer partner" type="tel" value={t.partnerPhone} onChange={(v) => update((x) => ({ ...x, partnerPhone: v }))} />
      </div>
    </Section>
  );
}

const NEXT_STATUS: Record<ChecklistStatus, ChecklistStatus> = { nog_niet: 'gedaan', gedaan: 'nvt', nvt: 'nog_niet' };
const STATUS_TEXT: Record<ChecklistStatus, string> = { nog_niet: 'nog niet gedaan', gedaan: 'gedaan', nvt: 'niet van toepassing' };

export function ChecklistSection({ t, update }: SectionProps) {
  return (
    <Section id="s13" title="Checklist voor vertrek">
      <ul className="checklist">
        {CHECKLIST_KEYS.map((k) => {
          const status = t.checklist[k];
          return (
            <li key={k}>
              <button
                type="button"
                className={`check-row ${status}`}
                aria-label={`${CHECKLIST_LABELS[k]}: ${STATUS_TEXT[status]}. Tik om te wijzigen.`}
                onClick={() => update((x) => ({ ...x, checklist: { ...x.checklist, [k]: NEXT_STATUS[x.checklist[k]] } }))}
              >
                <span className={`check-box ${status}`} aria-hidden="true">
                  {status === 'gedaan' ? '✓' : status === 'nvt' ? '✕' : ''}
                </span>
                <span className="check-text">{CHECKLIST_LABELS[k]}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function ClosureSection({ t, update }: SectionProps) {
  const c = t.closure;
  const set = <K extends keyof Transport['closure']>(k: K, v: Transport['closure'][K]) => update((x) => ({ ...x, closure: { ...x.closure, [k]: v } }));
  return (
    <Section id="s14" title="Transport">
      <div className="grid">
        <TimepointField label="Vertrek met kind" value={c.departedCotsideAt} onChange={(v) => set('departedCotsideAt', v)} />
      </div>
      <TextArea label="Gebeurtenissen tijdens transport" value={c.eventsDuringTransport} onChange={(v) => set('eventsDuringTransport', v)} rows={4} />
      <div className="grid">
        <TimepointField label="Aankomst" value={c.arrivedReceivingAt} onChange={(v) => set('arrivedReceivingAt', v)} />
      </div>
    </Section>
  );
}
