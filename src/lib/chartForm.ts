import type {
  ChartFormData,
  FieldConfidence,
  Prescription,
  SavedChart,
  TextFieldKey } from
'../types';

/** Today's date as YYYY-MM-DD in the user's local time zone. */
export function todayISO() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const emptyPrescription = (): Prescription => ({
  medicineName: '',
  dosage: '',
  frequency: '',
  duration: '',
  instructions: ''
});

export function emptyChartForm(visitDate = todayISO()): ChartFormData {
  return {
    visitDate,
    reasonForVisit: '',
    appointmentType: 'Follow-up',
    height: '',
    weight: '',
    bloodPressure: '',
    pulseRate: '',
    respiratoryRate: '',
    temperature: '',
    oxygenSaturation: '',
    symptoms: [''],
    durationOfSymptoms: '',
    severityLevel: '', // not assumed: blank until someone records it
    additionalSymptomNotes: '',
    pastIllness: '',
    previousSurgeries: '',
    allergies: '',
    familyMedicalHistory: '',
    currentMedications: '',
    hemoglobin: '',
    vitaminD: '',
    bloodSugar: '',
    cholesterol: '',
    plateletCount: '',
    thyroid: '',
    primaryDiagnosis: '',
    secondaryDiagnosis: '',
    clinicalAssessment: '',
    prescriptions: [emptyPrescription()],
    doctorObservations: '',
    patientConditionNotes: '',
    additionalComments: '',
    nextVisitDate: '',
    followUpInstructions: '',
    lifestyleAdvice: ''
  };
}

/** Copy of a chart with blank symptom lines and empty medicine rows removed. */
export function cleanChartForm(data: ChartFormData): ChartFormData {
  return {
    ...data,
    symptoms: data.symptoms.map((s) => s.trim()).filter(Boolean),
    prescriptions: data.prescriptions.
    filter((rx) => Object.values(rx).some((v) => v.trim())).
    map((rx) => ({ ...rx }))
  };
}

/** BMI from height (cm) and weight (kg), or '' when either is missing. */
export function calcBmi(height: string, weight: string) {
  const h = Number(height) / 100;
  const w = Number(weight);
  return h > 0 && w > 0 ? (w / (h * h)).toFixed(1) : '';
}

/** Age in whole years today. */
export function ageFromDob(dob: string) {
  const [y, m, d] = dob.split('-').map(Number);
  const now = new Date();
  const before = now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d);
  return now.getFullYear() - y - (before ? 1 : 0);
}

/** Formats a YYYY-MM-DD date without shifting it a day through UTC. */
export function formatDateOnly(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString();
}

/** The date a chart describes: its visit date, else the day it was created. */
export const chartDate = (chart: SavedChart) =>
chart.data.visitDate || chart.createdAt.slice(0, 10);

/** Newest visit first; charts from the same day are ordered by creation time. */
export function sortChartsNewestFirst(charts: SavedChart[]) {
  return [...charts].sort(
    (a, b) =>
    chartDate(b).localeCompare(chartDate(a)) ||
    b.createdAt.localeCompare(a.createdAt)
  );
}

export interface LatestValue {
  value: string; // '' when no chart has recorded this field
  chart?: SavedChart; // chart the value was taken from
  ai?: FieldConfidence;
}

/**
 * Most recent recorded value of a field: taken from the newest chart that
 * has it filled in, so a field left blank in the latest chart falls back to
 * the value from an earlier chart. `charts` must be sorted newest first.
 */
export function latestValue(
charts: SavedChart[],
key: TextFieldKey)
: LatestValue {
  const chart = charts.find(
    (c) => c.data[key].trim() || c.clearedFields?.includes(key)
  );
  return chart?.data[key].trim() ?
  { value: chart.data[key], chart, ai: chart.aiConfidence?.[key] } :
  { value: '' };
}
