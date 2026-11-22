import { useEffect, useMemo, useRef } from 'react';
import { ActivityIcon, AlertTriangleIcon, CheckIcon, ClipboardListIcon, FlaskConicalIcon, SaveIcon } from 'lucide-react';
import { toast } from 'sonner';
import { SavedChart, TextFieldKey, User } from '../types';
import { update, useData } from '../lib/store';
import { reviewValue, saveRecord } from '../lib/actions';
import { formErrors } from '../lib/clinical';
import { AUTO_FILL_SCORE } from '../lib/extractFields';
import { calcBmi, chartDate, emptyChartForm, formatDateOnly, latestValue, LatestValue } from '../lib/chartForm';
import { scoreStyle } from '../lib/scoreStyle';

interface RecordFieldDef {
  key: TextFieldKey;
  label: string;
}

// Labels match the New Patient Chart form so values are easy to trace back
const VITAL_FIELDS: RecordFieldDef[] = [
  { key: 'pulseRate', label: 'Pulse Rate (bpm)' },
  { key: 'bloodPressure', label: 'Blood Pressure (Sys/Dia)' },
  { key: 'oxygenSaturation', label: 'Oxygen Saturation (SpO2 %)' },
  { key: 'temperature', label: 'Body Temperature (°C)' },
  { key: 'respiratoryRate', label: 'Respiratory Rate' },
  { key: 'height', label: 'Height (cm)' },
  { key: 'weight', label: 'Weight (kg)' }
];
const LAB_FIELDS: RecordFieldDef[] = [
  { key: 'hemoglobin', label: 'Hemoglobin Level' },
  { key: 'vitaminD', label: 'Vitamin D Level' },
  { key: 'bloodSugar', label: 'Blood Sugar (Fasting/Random)' },
  { key: 'cholesterol', label: 'Cholesterol Level' },
  { key: 'plateletCount', label: 'Platelet Count' },
  { key: 'thyroid', label: 'Thyroid (TSH)' }
];
const SUMMARY_FIELDS: RecordFieldDef[] = [
  { key: 'primaryDiagnosis', label: 'Primary Diagnosis' },
  { key: 'allergies', label: 'Allergies' },
  { key: 'currentMedications', label: 'Current Medications' },
  { key: 'pastIllness', label: 'Past Illness' }
];
const TEXT_FIELDS: RecordFieldDef[] = [
  { key: 'reasonForVisit', label: 'Chief Complaint' },
  { key: 'doctorObservations', label: 'Clinical Notes' }
];
const RECORD_FIELDS = [...TEXT_FIELDS, ...SUMMARY_FIELDS, ...VITAL_FIELDS, ...LAB_FIELDS];

interface MedicalRecordProps {
  patientId: string;
  user: User;
  charts: SavedChart[]; // newest first
  highlightField?: string | null; // field key or label, e.g. from the Flagged page
}

/**
 * The patient's current record: every field shows its value from the latest chart, falling
 * back to the most recent earlier chart that recorded it. Unsaved edits live in the store,
 * so they survive switching tabs or pages.
 */
export function MedicalRecord({ patientId, user, charts, highlightField }: MedicalRecordProps) {
  const edits = useData().recordDrafts[patientId];
  const latest = useMemo(
    () =>
      Object.fromEntries(RECORD_FIELDS.map(({ key }) => [key, latestValue(charts, key)])) as Record<string, LatestValue>,
    [charts]
  );
  const refs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!highlightField) return;
    const field = RECORD_FIELDS.find(
      (f) => f.key === highlightField || f.label.toUpperCase() === highlightField.toUpperCase()
    );
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(
      setTimeout(() => {
        const el = field && refs.current[field.key];
        if (!el) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('ring-2', 'ring-blue-500');
        timers.push(setTimeout(() => el.classList.remove('ring-2', 'ring-blue-500'), 3000));
      }, 350)
    );
    return () => timers.forEach(clearTimeout);
  }, [highlightField]);

  const valueOf = (key: TextFieldKey) => edits?.[key]?.value ?? latest[key].value;
  const changes = RECORD_FIELDS.filter(({ key }) => valueOf(key) !== latest[key].value).map(({ key }) => ({
    key,
    value: valueOf(key)
  }));

  const setValue = (key: TextFieldKey, value: string) =>
    update((d) => {
      const next = { ...d.recordDrafts[patientId], [key]: { key, value } };
      if (value === latest[key].value) delete next[key];
      return { ...d, recordDrafts: { ...d.recordDrafts, [patientId]: next } };
    });

  const handleSave = () => {
    const errors = formErrors({
      ...emptyChartForm(),
      ...Object.fromEntries(changes.map((c) => [c.key, c.value]))
    });
    if (errors.length) {
      toast.error('Please fix before saving', { description: errors.join('. ') });
      return;
    }
    saveRecord(patientId, user, changes);
    toast.success('Changes saved successfully');
  };

  const sourceNote = (key: TextFieldKey) => {
    const source = latest[key];
    if (!source.chart || source.chart.id === charts[0]?.id || valueOf(key) !== source.value) return null;
    return <p className="mt-2 text-xs text-slate-500">From chart of {formatDateOnly(chartDate(source.chart))}</p>;
  };

  const renderCard = ({ key, label }: RecordFieldDef) => {
    const edited = valueOf(key) !== latest[key].value;
    // A value typed by hand is no longer the AI's reading
    const ai = edited ? undefined : latest[key].ai;
    const review = !!ai && ai.score < AUTO_FILL_SCORE;
    const suggested = review ? ai.suggestedCorrection : undefined;
    return (
      <div
        key={key}
        ref={(el) => {
          refs.current[key] = el;
        }}
        className={`rounded-xl border p-4 transition-all ${review || edited ? 'border-amber-200 bg-amber-50' : 'border-slate-200'}`}>
        <div className="mb-2 flex items-start justify-between gap-2">
          <label htmlFor={`record-${key}`} className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {label}
          </label>
          {ai && (
            <span className={`flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${scoreStyle(ai.score)}`}>
              {review && <AlertTriangleIcon className="h-3 w-3" />}
              {ai.score}% voice
            </span>
          )}
        </div>
        <input
          id={`record-${key}`}
          value={valueOf(key)}
          title={valueOf(key)}
          placeholder="-"
          onChange={(e) => setValue(key, e.target.value)}
          className="w-full border-b border-slate-300 bg-transparent p-2 font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
        />
        {sourceNote(key)}
        {review && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-amber-700">
              {suggested ? `Suggested: ${suggested}` : 'Low confidence, please confirm'}
            </span>
            {suggested && (
              <button
                onClick={() => {
                  reviewValue(patientId, user, key, suggested, label);
                  toast.success('Correction saved');
                }}
                className="flex items-center gap-1 font-semibold text-emerald-700">
                <CheckIcon className="h-3.5 w-3.5" />
                Accept
              </button>
            )}
            <button
              onClick={() => {
                reviewValue(patientId, user, key, latest[key].value, label);
                toast.success('Value confirmed');
              }}
              className="font-semibold text-slate-700">
              Keep {latest[key].value}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderTextArea = ({ key, label }: RecordFieldDef) => (
    <div
      ref={(el) => {
        refs.current[key] = el;
      }}
      className="rounded-lg">
      <label htmlFor={`record-${key}`} className="mb-2 block text-sm font-semibold text-slate-700">
        {label}
      </label>
      <textarea
        id={`record-${key}`}
        value={valueOf(key)}
        placeholder="-"
        onChange={(e) => setValue(key, e.target.value)}
        className="input min-h-[80px]"
      />
      {sourceNote(key)}
    </div>
  );

  const group = (title: string, Icon: typeof ActivityIcon, fields: RecordFieldDef[], extra?: React.ReactNode) => (
    <div>
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
        <Icon className="h-4 w-4 text-blue-600" />
        {title}
      </h3>
      <div className="grid gap-3 md:grid-cols-2">
        {fields.map(renderCard)}
        {extra}
      </div>
    </div>
  );

  return (
    <div className="card">
      <div className="border-b border-slate-200 px-6 py-4">
        <h2 className="font-semibold text-slate-900">Structured Medical Record</h2>
        <p className="mt-1 text-xs text-slate-500">
          {charts[0]
            ? `Showing the latest chart (${formatDateOnly(chartDate(charts[0]))}). Fields it did not record show the most recent earlier value.`
            : 'No charts yet. Values appear here once a chart is saved.'}
        </p>
      </div>

      <div className="space-y-7 p-4 sm:p-6">
        {renderTextArea(TEXT_FIELDS[0])}
        {group('Summary', ClipboardListIcon, SUMMARY_FIELDS)}
        {group(
          'Vitals & Measurements',
          ActivityIcon,
          VITAL_FIELDS,
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Body Mass Index (BMI)</p>
            <p className="mt-2 p-2 font-medium text-slate-900">{calcBmi(valueOf('height'), valueOf('weight')) || '-'}</p>
            <p className="text-xs text-slate-500">Calculated from height and weight</p>
          </div>
        )}
        {group('Lab Values', FlaskConicalIcon, LAB_FIELDS)}
        {renderTextArea(TEXT_FIELDS[1])}
      </div>

      <div
        className={`flex flex-wrap items-center justify-end gap-3 rounded-b-2xl border-t border-slate-200 bg-white px-6 py-3 ${
          changes.length ? 'sticky bottom-0 z-10' : ''
        }`}>
        {changes.length > 0 && (
          <>
            <span className="flex items-center gap-1.5 text-sm font-medium text-amber-700">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
              Unsaved changes
            </span>
            <button
              onClick={() => update((d) => ({ ...d, recordDrafts: { ...d.recordDrafts, [patientId]: undefined } }))}
              className="btn btn-secondary">
              Discard
            </button>
          </>
        )}
        <button onClick={handleSave} disabled={!changes.length} className="btn btn-primary">
          <SaveIcon className="h-4 w-4" />
          Save Changes
        </button>
      </div>
    </div>
  );
}
