/** Database rows to the shapes the app uses. Anything not mapped here never leaves the server. */
import type {
  Account,
  ActivityItem,
  Appointment,
  Doctor,
  ImagingRecord,
  LabReport,
  Notification,
  Patient,
  SavedChart,
  User
} from '../../src/types';
import type { Row } from '../db/index.ts';

const iso = (value: unknown) => new Date(value as string | Date).toISOString();

export const toUser = (r: Row): User => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: r.role,
  department: r.department,
  specialty: r.specialty,
  qualification: r.qualification,
  yearsOfExperience: r.experience ?? undefined
});

export const toAccount = (r: Row): Account => ({
  ...toUser(r),
  status: r.status,
  hasPassword: !!r.password_hash,
  isDemo: r.is_demo,
  createdAt: iso(r.created_at),
  lastLoginAt: r.last_login_at ? iso(r.last_login_at) : undefined
});

/** What every signed-in person may know about a colleague: no email, no account details. */
export const toDoctor = (r: Row): Doctor => ({
  id: r.id,
  name: r.name,
  department: r.department,
  specialty: r.specialty,
  qualification: r.qualification,
  yearsOfExperience: r.experience ?? undefined,
  active: r.status === 'active' && r.role === 'Doctor'
});

export const toPatient = (r: Row): Patient => ({
  id: r.id,
  name: r.name,
  dob: r.dob,
  gender: r.gender,
  bloodType: r.blood_type,
  department: r.department,
  status: r.status,
  assignedDoctorId: r.doctor_id ?? '',
  phone: r.phone,
  email: r.email,
  emergencyContact: r.emergency_contact,
  isDemo: r.is_demo,
  version: r.version,
  lastUpdated: iso(r.updated_at)
});

export const toChart = (r: Row): SavedChart => ({
  id: r.id,
  patientId: r.patient_id,
  authorId: r.author_id ?? undefined,
  doctorName: r.author_name,
  createdAt: iso(r.created_at),
  lastModified: iso(r.updated_at),
  version: r.version,
  data: r.data,
  aiConfidence: r.ai_confidence,
  clearedFields: r.cleared,
  consultation: r.consultation ?? undefined,
  transcript: r.transcript || undefined
});

/** Documents are always read together with their file's name, type and size, never its bytes. */
export const DOCUMENT_SELECT = `
  SELECT d.*, f.name AS file_name, f.mime AS file_mime, f.size AS file_size
  FROM documents d LEFT JOIN files f ON f.id = d.file_id`;

export const toReport = (r: Row): LabReport => ({
  id: r.id,
  patientId: r.patient_id,
  title: r.meta.title,
  department: r.meta.department,
  reportDate: r.meta.reportDate,
  notes: r.meta.notes || undefined,
  fileName: r.file_name,
  fileType: r.file_mime,
  fileSize: r.file_size,
  fileUrl: `/api/files/${r.file_id}`,
  uploadedBy: r.uploaded_by,
  uploadedAt: iso(r.created_at)
});

export const toImaging = (r: Row): ImagingRecord => ({
  id: r.id,
  patientId: r.patient_id,
  type: r.meta.type,
  date: r.meta.date,
  status: r.meta.status,
  bodyPart: r.meta.bodyPart,
  orderedBy: r.meta.orderedBy,
  radiologist: r.meta.radiologist,
  findings: r.meta.findings,
  impression: r.meta.impression,
  version: r.version,
  fileName: r.file_name ?? undefined,
  fileType: r.file_mime ?? undefined,
  fileUrl: r.file_id ? `/api/files/${r.file_id}` : undefined
});

export const toAppointment = (r: Row): Appointment => ({
  id: r.id,
  patientId: r.patient_id,
  doctorId: r.doctor_id ?? '',
  startsAt: iso(r.starts_at),
  minutes: r.minutes,
  type: r.type,
  mode: r.mode,
  status: r.status,
  notes: r.notes,
  version: r.version
});

export const toActivity = (r: Row): ActivityItem => ({
  id: r.id,
  type: r.type,
  description: r.description,
  timestamp: iso(r.created_at),
  userId: r.user_id,
  userName: r.user_name,
  patientId: r.patient_id ?? undefined
});

export const toNotification = (r: Row): Notification => ({
  id: r.id,
  type: r.type,
  message: r.message,
  isRead: r.is_read,
  timestamp: iso(r.created_at),
  patientId: r.patient_id ?? undefined
});
