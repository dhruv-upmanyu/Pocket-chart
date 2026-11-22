/**
 * Every change to saved data. The server decides and logs it; these functions send it
 * and show what went wrong. Each resolves to whether it worked.
 */
import { toast } from 'sonner';
import { api, ApiError, errorMessage, fileToBase64 } from './api';
import { cleanChartForm, emptyChartForm, sortChartsNewestFirst, todayISO } from './chartForm';
import { filledByAi } from './autofill';
import { applyChange, dropDraft, getData, holdDraft, reload, setDraft } from './store';
import type {
  Appointment,
  ChartDraft,
  DataChange,
  ImagingRecord,
  Patient,
  RecordChange,
  Role,
  SavedChart,
  TextFieldKey
} from '../types';

const uuid = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

type Reply = { change?: DataChange };

/** `send` is repeated with acknowledged=true when the user accepts a safety warning. */
async function mutate<T extends Reply>(send: (acknowledged: boolean) => Promise<T>, acknowledged = false): Promise<T | null> {
  try {
    const result = await send(acknowledged);
    applyChange(result.change);
    return result;
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.code === 'signed_out' || e.code === 'user_changed') return null;
      if (e.code === 'safety' && !acknowledged) {
        const { alerts } = e.details as { alerts: string[] };
        return window.confirm(`Safety warning:\n\n${alerts.join('\n')}\n\nSave anyway? This will be logged.`)
          ? mutate(send, true)
          : null;
      }
      if (e.code === 'stale' || e.status === 404) void reload();
    }
    toast.error(errorMessage(e));
    return null;
  }
}

// ---------- drafts ----------

export const emptyDraft = (): ChartDraft => ({ form: emptyChartForm(), transcript: '', ai: {}, rejected: {} });

export function editDraft(patientId: string, change: (draft: ChartDraft) => ChartDraft) {
  const current = getData().drafts[patientId];
  const next = change(current ?? emptyDraft());
  if (next !== current) setDraft(patientId, 'chart', next);
}

export const discardDraft = (patientId: string) => setDraft(patientId, 'chart', null);

export function editRecordDraft(patientId: string, key: TextFieldKey, value: string | null) {
  const next = { ...getData().recordDrafts[patientId] };
  if (value === null) delete next[key];
  else next[key] = { key, value };
  setDraft(patientId, 'record', Object.keys(next).length ? next : null);
}

export const discardRecordDraft = (patientId: string) => setDraft(patientId, 'record', null);

/** Starts a new chart from the patient's latest one. */
export function copyLatestChart(patientId: string) {
  const latest = sortChartsNewestFirst(getData().charts.filter((c) => c.patientId === patientId))[0];
  if (!latest) return false;
  const blank = emptyChartForm();
  setDraft(patientId, 'chart', {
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
  });
  return true;
}

// ---------- charts ----------

// Kept until a save succeeds, so retrying after a lost reply cannot create two charts
const newChartIds = new Map<string, string>();

export async function saveNewChart(patientId: string, draft: ChartDraft) {
  const aiConfidence: SavedChart['aiConfidence'] = {};
  (Object.keys(draft.ai) as (keyof typeof draft.ai)[]).forEach((key) => {
    if (key === 'symptoms' || key === 'prescriptions') return;
    const fill = filledByAi(draft, key);
    if (fill) aiConfidence[key] = { score: fill.score };
  });
  const id = newChartIds.get(patientId) ?? `cht_${uuid()}`;
  newChartIds.set(patientId, id);

  await holdDraft(patientId, 'chart');
  const result = await mutate(async (acknowledged) => {
    try {
      return await api.post<Reply>(`/api/patients/${patientId}/charts`, {
        id,
        data: cleanChartForm(draft.form),
        aiConfidence,
        consultation: draft.consultation,
        transcript: draft.transcript,
        acknowledged
      });
    } catch (e) {
      // The first attempt worked and only its reply was lost
      if (e instanceof ApiError && e.code === 'duplicate') return { change: { resync: true } } as Reply;
      throw e;
    }
  });

  if (!result) {
    const current = getData().drafts[patientId];
    if (current) setDraft(patientId, 'chart', current); // not saved, so keep autosaving it
    return false;
  }
  newChartIds.delete(patientId);
  dropDraft(patientId, 'chart');
  return true;
}

export async function saveEditedChart(chart: SavedChart) {
  return !!(await mutate((acknowledged) =>
    api.patch<Reply>(`/api/charts/${chart.id}`, { version: chart.version, data: chart.data, acknowledged })
  ));
}

function latestChartOf(patientId: string) {
  const latest = sortChartsNewestFirst(getData().charts.filter((c) => c.patientId === patientId))[0];
  return { baseId: latest?.id ?? null, baseVersion: latest?.version };
}

export async function saveRecord(patientId: string, changes: RecordChange[]) {
  await holdDraft(patientId, 'record');
  const result = await mutate((acknowledged) =>
    api.patch<Reply>(`/api/patients/${patientId}/record`, { changes, ...latestChartOf(patientId), acknowledged })
  );
  if (result) {
    dropDraft(patientId, 'record');
    return true;
  }
  const current = getData().recordDrafts[patientId];
  if (current) setDraft(patientId, 'record', current);
  return false;
}

/** Accept a suggested correction, or confirm the value as it stands. */
export async function reviewValue(patientId: string, key: TextFieldKey, value: string, label: string) {
  const result = await mutate((acknowledged) =>
    api.patch<Reply>(`/api/patients/${patientId}/record`, {
      changes: [{ key, value }],
      reviewLabel: label,
      ...latestChartOf(patientId),
      acknowledged
    })
  );
  if (!result) return false;
  if (getData().recordDrafts[patientId]?.[key]) editRecordDraft(patientId, key, null);
  return true;
}

// ---------- patients ----------

export type PatientInput = Pick<
  Patient,
  'name' | 'dob' | 'gender' | 'bloodType' | 'phone' | 'email' | 'emergencyContact' | 'assignedDoctorId'
>;

export async function addPatient(input: PatientInput) {
  return (await mutate(() => api.post<Reply & { id: string }>('/api/patients', input)))?.id ?? '';
}

export async function changePatient(patientId: string, change: Partial<Patient>) {
  return !!(await mutate(() => api.patch<Reply>(`/api/patients/${patientId}`, change)));
}

export async function deletePatient(patientId: string, confirm: string) {
  return !!(await mutate(() => api.del<Reply>(`/api/patients/${patientId}`, { confirm })));
}

export function recordViewed(patientId: string) {
  api.post(`/api/patients/${patientId}/viewed`).catch(() => undefined);
}

// ---------- documents ----------

const encodeFile = async (file: File | null) => (file ? { name: file.name, base64: await fileToBase64(file) } : undefined);

export async function uploadReport(
  patientId: string,
  details: { title: string; department: string; reportDate: string; notes: string },
  file: File
) {
  return !!(await mutate(async () =>
    api.post<Reply>(`/api/patients/${patientId}/documents`, { kind: 'lab', ...details, file: await encodeFile(file) })
  ));
}

export type ImagingInput = Omit<ImagingRecord, 'id' | 'patientId' | 'version' | 'fileUrl' | 'fileName' | 'fileType'>;

export async function saveImaging(patientId: string, details: ImagingInput, file: File | null, existing?: ImagingRecord) {
  return !!(await mutate(async () => {
    const body = { ...details, file: await encodeFile(file) };
    return existing
      ? api.patch<Reply>(`/api/documents/${existing.id}`, { ...body, version: existing.version })
      : api.post<Reply>(`/api/patients/${patientId}/documents`, { kind: 'imaging', ...body });
  }));
}

export async function removeDocument(id: string) {
  return !!(await mutate(() => api.del<Reply>(`/api/documents/${id}`)));
}

// ---------- appointments ----------

export type AppointmentInput = Pick<Appointment, 'patientId' | 'startsAt' | 'minutes' | 'type' | 'mode' | 'notes'>;

export async function bookAppointment(input: AppointmentInput) {
  return !!(await mutate(() => api.post<Reply>('/api/appointments', input)));
}

export async function changeAppointment(appointment: Appointment, change: Partial<Appointment>) {
  return !!(await mutate(() =>
    api.patch<Reply>(`/api/appointments/${appointment.id}`, { ...change, version: appointment.version })
  ));
}

// ---------- accounts (administrators) ----------

export async function inviteUser(input: { name: string; email: string; role: Role; department: string; specialty: string }) {
  return (await mutate(() => api.post<Reply & { link: string }>('/api/users', input)))?.link ?? '';
}

export async function changeAccount(id: string, change: { role?: Role; status?: 'active' | 'disabled' }) {
  return !!(await mutate(() => api.patch<Reply>(`/api/users/${id}`, change)));
}

export async function createPasswordLink(id: string) {
  return (await mutate(() => api.post<Reply & { link: string }>(`/api/users/${id}/password-link`)))?.link ?? '';
}

export async function rejectAccount(id: string) {
  return !!(await mutate(() => api.del<Reply>(`/api/users/${id}`)));
}

export async function setSamples(load: boolean) {
  return !!(await mutate(() => (load ? api.post<Reply>('/api/samples') : api.del<Reply>('/api/samples'))));
}

// ---------- other ----------

export function markNotificationsRead(id?: string) {
  void mutate(() => api.post<Reply>('/api/notifications/read', id ? { id } : {}));
}

export async function endRoom(room: string) {
  return !!(await mutate(() => api.del<Reply>(`/api/rooms/${room}`)));
}
