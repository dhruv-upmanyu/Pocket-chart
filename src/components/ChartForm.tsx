import { PlusIcon, SparklesIcon, XIcon } from 'lucide-react';
import { calcBmi, ageFromDob, emptyPrescription, formatDateOnly } from '../lib/chartForm';
import { editDraft } from '../lib/actions';
import { filledByAi } from '../lib/autofill';
import type { FormKey } from '../lib/extractFields';
import { mockDoctors } from '../data/mockData';
import type { ChartDraft, ChartFormData, Patient, Prescription, TextFieldKey, User } from '../types';

interface FieldDef {
  key: TextFieldKey;
  label: string;
  input?: 'number' | 'date' | 'textarea';
  options?: string[];
  placeholder?: string;
}

const VISIT: FieldDef[] = [
  { key: 'reasonForVisit', label: 'Reason for Visit' },
  { key: 'appointmentType', label: 'Appointment Type', options: ['New', 'Follow-up'] }
];
const VITALS: FieldDef[] = [
  { key: 'height', label: 'Height (cm)', input: 'number' },
  { key: 'weight', label: 'Weight (kg)', input: 'number' },
  { key: 'bloodPressure', label: 'Blood Pressure (Sys/Dia)', placeholder: '120/80' },
  { key: 'pulseRate', label: 'Pulse Rate (bpm)', input: 'number' },
  { key: 'respiratoryRate', label: 'Respiratory Rate', input: 'number' },
  { key: 'temperature', label: 'Body Temperature (°C)', input: 'number' },
  { key: 'oxygenSaturation', label: 'Oxygen Saturation (SpO2 %)', input: 'number' }
];
const SYMPTOMS: FieldDef[] = [
  { key: 'durationOfSymptoms', label: 'Duration of Symptoms' },
  { key: 'severityLevel', label: 'Severity Level', options: ['', 'Mild', 'Moderate', 'Severe'] },
  { key: 'additionalSymptomNotes', label: 'Additional Notes', input: 'textarea' }
];
const HISTORY: FieldDef[] = [
  { key: 'pastIllness', label: 'Past Illness', input: 'textarea' },
  { key: 'previousSurgeries', label: 'Previous Surgeries', input: 'textarea' },
  { key: 'allergies', label: 'Allergies', input: 'textarea' },
  { key: 'familyMedicalHistory', label: 'Family Medical History', input: 'textarea' },
  { key: 'currentMedications', label: 'Current Medications', input: 'textarea' }
];
const LABS: FieldDef[] = [
  { key: 'hemoglobin', label: 'Hemoglobin Level' },
  { key: 'vitaminD', label: 'Vitamin D Level' },
  { key: 'bloodSugar', label: 'Blood Sugar (Fasting/Random)' },
  { key: 'cholesterol', label: 'Cholesterol Level' },
  { key: 'plateletCount', label: 'Platelet Count' },
  { key: 'thyroid', label: 'Thyroid (TSH)' }
];
const DIAGNOSIS: FieldDef[] = [
  { key: 'primaryDiagnosis', label: 'Primary Diagnosis' },
  { key: 'secondaryDiagnosis', label: 'Secondary Diagnosis' },
  { key: 'clinicalAssessment', label: 'Clinical Assessment', input: 'textarea' }
];
const NOTES: FieldDef[] = [
  { key: 'doctorObservations', label: 'Doctor Observations', input: 'textarea' },
  { key: 'patientConditionNotes', label: 'Patient Condition Notes', input: 'textarea' },
  { key: 'additionalComments', label: 'Additional Clinical Comments', input: 'textarea' }
];
const FOLLOW_UP: FieldDef[] = [
  { key: 'nextVisitDate', label: 'Next Visit Date', input: 'date' },
  { key: 'followUpInstructions', label: 'Follow-Up Instructions', input: 'textarea' },
  { key: 'lifestyleAdvice', label: 'Lifestyle / Dietary Advice', input: 'textarea' }
];
const RX_FIELDS: [keyof Prescription, string][] = [
  ['medicineName', 'Medicine Name'],
  ['dosage', 'Dosage'],
  ['frequency', 'Frequency'],
  ['duration', 'Duration'],
  ['instructions', 'Special Instructions']
];

function Section({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <h3 className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5 font-semibold text-slate-900">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs text-white">{number}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

// Declared outside the form: a component defined during render would lose input focus on every keystroke
function Row({ label, filled, children }: { label: string; filled?: boolean; children: React.ReactNode }) {
  return (
    <div className={`border-b border-slate-100 last:border-b-0 sm:flex ${filled ? 'bg-emerald-50' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-5 pt-3 text-sm font-medium text-slate-700 sm:w-1/3 sm:shrink-0 sm:py-3">
        {label}
        {filled && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            <SparklesIcon className="h-3 w-3" />
            Voice
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1 px-5 py-2.5">{children}</div>
    </div>
  );
}

const readOnlyClass = 'input cursor-not-allowed text-slate-500';

export function ChartForm({ patient, user, draft }: { patient: Patient; user: User; draft: ChartDraft }) {
  const { form } = draft;
  const author = mockDoctors.find((d) => d.name === user.name);

  const change = (recipe: (f: ChartFormData) => Partial<ChartFormData>) =>
    editDraft(patient.id, (d) => ({ ...d, form: { ...d.form, ...recipe(d.form) } }));
  const isVoice = (key: FormKey) => !!filledByAi(draft, key);

  const fields = (defs: FieldDef[]) =>
    defs.map(({ key, label, input, options, placeholder }) => {
      const props = {
        id: `field-${key}`,
        name: key,
        'aria-label': label,
        value: form[key],
        placeholder,
        className: `input ${input === 'textarea' ? 'min-h-[60px]' : ''}`,
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
          const { value } = e.target;
          change(() => ({ [key]: value }));
        }
      };
      return (
        <Row key={key} label={label} filled={isVoice(key)}>
          {options ? (
            <select {...props}>
              {options.map((o) => (
                <option key={o} value={o}>
                  {o || 'Not recorded'}
                </option>
              ))}
            </select>
          ) : input === 'textarea' ? (
            <textarea {...props} />
          ) : (
            <input type={input ?? 'text'} step={input === 'number' ? 'any' : undefined} {...props} />
          )}
        </Row>
      );
    });

  return (
    <div className="space-y-5">
      <Section number={1} title="Patient Information">
        <div className="p-5">
          <p className="mb-4 text-xs italic text-slate-500">Personal details managed by administrator</p>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ['Name', patient.name],
              ['Patient ID', patient.id],
              ['Age / DOB', `${ageFromDob(patient.dob)} / ${formatDateOnly(patient.dob)}`],
              ['Gender', patient.gender],
              ['Blood Type', patient.bloodType],
              ['Department', patient.department]
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">{label}</dt>
                <dd className="text-right font-medium text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      <Section number={2} title="Visit Information">
        {fields([{ key: 'visitDate', label: 'Visit Date', input: 'date' }])}
        <Row label="Recorded By">
          <input readOnly value={user.name} className={readOnlyClass} />
        </Row>
        <Row label="Department / Specialization">
          <input readOnly value={author ? `${author.department} / ${author.specialty}` : user.role} className={readOnlyClass} />
        </Row>
        {fields(VISIT)}
      </Section>

      <Section number={3} title="Vital Signs">
        {fields(VITALS)}
        <Row label="Body Mass Index (BMI)">
          <input readOnly value={calcBmi(form.height, form.weight)} placeholder="Auto-calculated" className={readOnlyClass} />
        </Row>
      </Section>

      <Section number={4} title="Symptoms">
        {form.symptoms.map((symptom, idx) => (
          <Row key={idx} label={`Symptom ${idx + 1}`} filled={!!symptom && isVoice('symptoms')}>
            <div className="flex gap-2">
              <input
                name={`symptom-${idx}`}
                aria-label={`Symptom ${idx + 1}`}
                value={symptom}
                onChange={(e) => {
                  const { value } = e.target;
                  change((f) => ({ symptoms: f.symptoms.map((s, i) => (i === idx ? value : s)) }));
                }}
                className="input"
              />
              <button
                type="button"
                aria-label="Remove symptom"
                onClick={() =>
                  change((f) => {
                    const rest = f.symptoms.filter((_, i) => i !== idx);
                    return { symptoms: rest.length ? rest : [''] };
                  })
                }
                className="icon-btn">
                <XIcon className="h-4 w-4" />
              </button>
            </div>
          </Row>
        ))}
        <div className="flex justify-end border-b border-slate-100 px-5 py-2.5">
          <button
            type="button"
            onClick={() => change((f) => ({ symptoms: [...f.symptoms, ''] }))}
            className="flex items-center gap-1.5 text-sm font-medium text-blue-600">
            <PlusIcon className="h-4 w-4" /> Add Symptom
          </button>
        </div>
        {fields(SYMPTOMS)}
      </Section>

      <Section number={5} title="Medical History">
        {fields(HISTORY)}
      </Section>

      <Section number={6} title="Laboratory Results">
        {fields(LABS)}
      </Section>

      <Section number={7} title="Diagnosis">
        {fields(DIAGNOSIS)}
      </Section>

      <Section number={8} title="Prescription">
        {form.prescriptions.map((rx, idx) => (
          <div key={idx} className="border-b border-slate-200">
            <div className="flex items-center justify-between bg-slate-50 px-5 py-2">
              <span className="text-xs font-semibold uppercase text-slate-500">Medication {idx + 1}</span>
              <button
                type="button"
                aria-label="Remove medicine"
                onClick={() =>
                  change((f) => {
                    const rest = f.prescriptions.filter((_, i) => i !== idx);
                    return { prescriptions: rest.length ? rest : [emptyPrescription()] };
                  })
                }
                className="text-slate-500 hover:text-red-600">
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            {RX_FIELDS.map(([key, label]) => (
              <Row key={key} label={label} filled={!!rx[key] && isVoice('prescriptions')}>
                <input
                  name={`rx-${idx}-${key}`}
                  aria-label={label}
                  value={rx[key]}
                  onChange={(e) => {
                    const { value } = e.target;
                    change((f) => ({
                      prescriptions: f.prescriptions.map((r, i) => (i === idx ? { ...r, [key]: value } : r))
                    }));
                  }}
                  className="input"
                />
              </Row>
            ))}
          </div>
        ))}
        <div className="flex justify-end px-5 py-3">
          <button
            type="button"
            onClick={() => change((f) => ({ prescriptions: [...f.prescriptions, emptyPrescription()] }))}
            className="flex items-center gap-1.5 text-sm font-medium text-blue-600">
            <PlusIcon className="h-4 w-4" /> Add Another Medicine
          </button>
        </div>
      </Section>

      <Section number={9} title="Clinical Notes">
        {fields(NOTES)}
      </Section>

      <Section number={10} title="Follow-Up">
        {fields(FOLLOW_UP)}
      </Section>
    </div>
  );
}
