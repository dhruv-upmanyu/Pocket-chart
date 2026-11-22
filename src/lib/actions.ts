/** Every change to saved data goes through here, so each one is logged under the person who made it. */
import { cleanChartForm, emptyChartForm, sortChartsNewestFirst, todayISO } from './chartForm';
import { filledByAi } from './autofill';
import { deleteFile } from './files';
import { getData, update, type AppData } from './store';
import type {
  ActivityType,
  ChartDraft,
  LabReport,
  Patient,
  RecordChange,
  SavedChart,
  TextFieldKey,
  User
} from '../types';

export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function logged(d: AppData, user: User, type: ActivityType, description: string, patientId?: string): AppData {
  const timestamp = new Date().toISOString();
  return {
    ...d,
    patients: d.patients.map((p) => (p.id === patientId ? { ...p, lastUpdated: timestamp } : p)),
    activities: [
      { id: newId('a'), type, description, timestamp, userId: user.id, userName: user.name, patientId },
      ...d.activities
    ].slice(0, 300)
  };
}

const nameOf = (d: AppData, patientId: string) => d.patients.find((p) => p.id === patientId)?.name ?? patientId;

// ---------- drafts ----------

export const emptyDraft = (): ChartDraft => ({ form: emptyChartForm(), transcript: '', ai: {}, rejected: {} });

export function editDraft(patientId: string, change: (draft: ChartDraft) => ChartDraft) {
  update((d) => ({
    ...d,
    drafts: { ...d.drafts, [patientId]: change(d.drafts[patientId] ?? emptyDraft()) }
  }));
}

export function discardDraft(patientId: string) {
  update((d) => ({ ...d, drafts: { ...d.drafts, [patientId]: undefined } }));
}

/** Starts a new chart from the patient's latest one. */
export function copyLatestChart(patientId: string) {
  const latest = sortChartsNewestFirst(getData().charts.filter((c) => c.patientId === patientId))[0];
  if (!latest) return false;
  const blank = emptyChartForm();
  editDraft(patientId, () => ({
    ...emptyDraft(),
    form: {
      ...latest.data,
      visitDate: todayISO(),
      nextVisitDate: '',
      symptoms: latest.data.symptoms.length ? [...latest.data.symptoms] : blank.symptoms,
      prescriptions: latest.data.prescriptions.length
        ? latest.data.prescriptions.map((rx) => ({ ...rx }))
        : blank.prescriptions,
      // Measurements belong to one visit and must be taken again
      bloodPressure: '', pulseRate: '', respiratoryRate: '', temperature: '', oxygenSaturation: ''
    }
  }));
  return true;
}

// ---------- charts ----------

export function saveNewChart(patientId: string, user: User, draft: ChartDraft) {
  const now = new Date().toISOString();
  const data = cleanChartForm(draft.form);
  const aiConfidence: SavedChart['aiConfidence'] = {};
  (Object.keys(draft.ai) as (keyof typeof draft.ai)[]).forEach((key) => {
    if (key === 'symptoms' || key === 'prescriptions') return;
    const fill = filledByAi(draft, key);
    if (fill) aiConfidence[key] = { score: fill.score };
  });
  const chart: SavedChart = {
    id: newId('sc'),
    patientId,
    createdAt: now,
    lastModified: now,
    doctorName: user.name,
    data,
    aiConfidence,
    consultation: draft.consultation,
    transcript: draft.transcript.trim() || undefined
  };
  update((d) =>
    logged(
      { ...d, charts: [chart, ...d.charts], drafts: { ...d.drafts, [patientId]: undefined } },
      user,
      draft.consultation ? 'consultation' : 'chart_created',
      `${draft.consultation ? 'Video consultation chart' : 'New chart'} created for ${nameOf(d, patientId)}`,
      patientId
    )
  );
}

export function saveEditedChart(edited: SavedChart, user: User) {
  update((d) => {
    const before = d.charts.find((c) => c.id === edited.id);
    if (!before) return d;
    const cleared = new Set(before.clearedFields);
    (Object.keys(edited.data) as (keyof typeof edited.data)[]).forEach((key) => {
      if (key === 'symptoms' || key === 'prescriptions') return;
      if (edited.data[key].trim()) cleared.delete(key);
      else if (before.data[key].trim()) cleared.add(key);
    });
    const chart = { ...edited, clearedFields: [...cleared] };
    return logged(
      { ...d, charts: d.charts.map((c) => (c.id === chart.id ? chart : c)) },
      user,
      'field_updated',
      `Chart edited for ${nameOf(d, chart.patientId)}`,
      chart.patientId
    );
  });
}

function applyChanges(d: AppData, patientId: string, user: User, changes: RecordChange[]): AppData {
  const now = new Date().toISOString();
  const latest = sortChartsNewestFirst(d.charts.filter((c) => c.patientId === patientId))[0];
  const base: SavedChart = latest ?? {
    id: newId('sc'),
    patientId,
    createdAt: now,
    lastModified: now,
    doctorName: user.name,
    data: cleanChartForm(emptyChartForm())
  };
  const data = { ...base.data };
  const aiConfidence = { ...base.aiConfidence };
  const cleared = new Set<TextFieldKey>(base.clearedFields);
  changes.forEach(({ key, value, ai }) => {
    data[key] = value.trim();
    if (value.trim()) cleared.delete(key);
    else cleared.add(key);
    if (ai) aiConfidence[key] = ai;
    else delete aiConfidence[key];
  });
  const chart = { ...base, data, aiConfidence, clearedFields: [...cleared], lastModified: now };
  return { ...d, charts: latest ? d.charts.map((c) => (c.id === chart.id ? chart : c)) : [chart, ...d.charts] };
}

export function saveRecord(patientId: string, user: User, changes: RecordChange[]) {
  update((d) =>
    logged(
      { ...applyChanges(d, patientId, user, changes), recordDrafts: { ...d.recordDrafts, [patientId]: undefined } },
      user,
      'field_updated',
      `Medical record updated for ${nameOf(d, patientId)}`,
      patientId
    )
  );
}

/** Accept a suggested correction, or confirm the value as it stands. */
export function reviewValue(patientId: string, user: User, key: TextFieldKey, value: string, label: string) {
  update((d) => {
    const recordDraft = { ...d.recordDrafts[patientId] };
    delete recordDraft[key];
    return logged(
      {
        ...applyChanges(d, patientId, user, [{ key, value }]),
        recordDrafts: { ...d.recordDrafts, [patientId]: recordDraft }
      },
      user,
      'ai_correction',
      `${label} reviewed and set to ${value} for ${nameOf(d, patientId)}`,
      patientId
    );
  });
}

// ---------- reports ----------

export function addReport(report: LabReport, user: User) {
  update((d) =>
    logged(
      {
        ...d,
        reports: [report, ...d.reports],
        notifications: [
          {
            id: newId('n'),
            type: 'update',
            message: `${report.title} uploaded for ${nameOf(d, report.patientId)} (${report.patientId})`,
            timestamp: report.uploadedAt,
            isRead: false,
            patientId: report.patientId
          },
          ...d.notifications
        ]
      },
      user,
      'lab_uploaded',
      `${report.title} uploaded`,
      report.patientId
    )
  );
}

export function removeReport(report: LabReport, user: User) {
  update((d) =>
    logged(
      { ...d, reports: d.reports.filter((r) => r.id !== report.id) },
      user,
      'patient_updated',
      `${report.title} report removed`,
      report.patientId
    )
  );
  if (report.fileUrl.startsWith('idb:')) deleteFile(report.fileUrl.slice(4)).catch(() => undefined);
}

// ---------- patients ----------

export function addPatient(input: Omit<Patient, 'id' | 'lastUpdated' | 'age'>, user: User) {
  const d0 = getData();
  // Never reuse the number of a deleted patient that still appears in the activity log
  const used = [...d0.patients.map((p) => p.id), ...d0.activities.map((a) => a.patientId ?? '')];
  const id = `P-${Math.max(10000, ...used.map((v) => Number(v.slice(2)) || 0)) + 1}`;
  const now = new Date().toISOString();
  const patient: Patient = { ...input, id, age: 0, lastUpdated: now };
  update((d) =>
    logged(
      {
        ...d,
        patients: [patient, ...d.patients],
        notifications: [
          {
            id: newId('n'),
            type: 'assignment',
            message: `New patient ${patient.name} (${id}) has been registered`,
            timestamp: now,
            isRead: false,
            patientId: id
          },
          ...d.notifications
        ]
      },
      user,
      'patient_updated',
      `${patient.name} registered`,
      id
    )
  );
  return id;
}

export function changePatient(patientId: string, change: Partial<Patient>, user: User, description: string) {
  update((d) =>
    logged(
      { ...d, patients: d.patients.map((p) => (p.id === patientId ? { ...p, ...change } : p)) },
      user,
      'patient_updated',
      description,
      patientId
    )
  );
}

export function deletePatient(patientId: string, user: User) {
  const files = getData().reports.filter((r) => r.patientId === patientId && r.fileUrl.startsWith('idb:'));
  update((d) =>
    logged(
      {
        ...d,
        patients: d.patients.filter((p) => p.id !== patientId),
        charts: d.charts.filter((c) => c.patientId !== patientId),
        reports: d.reports.filter((r) => r.patientId !== patientId),
        schedule: d.schedule.filter((s) => s.patientId !== patientId),
        notifications: d.notifications.filter((n) => n.patientId !== patientId),
        drafts: { ...d.drafts, [patientId]: undefined },
        recordDrafts: { ...d.recordDrafts, [patientId]: undefined }
      },
      user,
      'patient_updated',
      `${nameOf(d, patientId)} and their charts deleted`,
      patientId
    )
  );
  files.forEach((r) => deleteFile(r.fileUrl.slice(4)).catch(() => undefined));
}

export function markNotificationsRead(id?: string) {
  update((d) => ({
    ...d,
    notifications: d.notifications.map((n) => (!id || n.id === id ? { ...n, isRead: true } : n))
  }));
}
