export type Role = 'Administrator' | 'Doctor';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatar?: string;
}

export interface Doctor {
  id: string;
  name: string;
  department: string;
  specialty: string;
  qualification?: string;
  yearsOfExperience?: number;
}

export type ChartStatus = 'Active' | 'Review Needed' | 'Archived';

export interface Patient {
  id: string;
  name: string;
  age: number;
  dob: string;
  gender: string;
  bloodType: string;
  assignedDoctorId: string;
  lastUpdated: string;
  status: ChartStatus;
  department: string;
  avatar?: string;
}

export type ActivityType =
'chart_created' |
'field_updated' |
'lab_uploaded' |
'imaging_uploaded' |
'ai_correction' |
'consultation' |
'patient_updated';

export interface ActivityItem {
  id: string;
  type: ActivityType;
  description: string;
  timestamp: string;
  userId: string;
  userName?: string; // who did it, for actions recorded by the app
  patientId?: string;
}

export interface ScheduleItem {
  id: string;
  patientId: string;
  patientName: string;
  dayOfWeek: number; // 1-7 (Mon-Sun)
  startTime: string; // "09:00"
  endTime: string; // "09:30"
  type: 'Consultation' | 'Follow-up' | 'Lab Review' | 'Procedure';
}

export interface Notification {
  id: string;
  type: 'assignment' | 'update';
  message: string;
  timestamp: string;
  isRead: boolean;
  patientId?: string;
}

export interface FlaggedMetric {
  label: string;
  currentValue: string;
  unit: string;
  targetValue?: string;
  severity: 'critical' | 'warning' | 'moderate';
  confidenceScore?: number; // only for values that came from dictation
  suggestedCorrection?: string;
  chartField?: keyof ChartFormData; // record field to highlight when opened
}

export interface FlaggedItem {
  id: string;
  patientId: string;
  patientName: string;
  avatar?: string;
  metrics: FlaggedMetric[];
  recommendation: string;
}

export interface ImagingRecord {
  id: string;
  patientId: string;
  type: string;
  date: string;
  status: 'Completed' | 'Pending';
  thumbnailUrl?: string;
  bodyPart?: string;
  orderedBy?: string;
  radiologist?: string;
  findings?: string;
  impression?: string;
}

// A report document from a testing department, uploaded by an administrator
export interface LabReport {
  id: string;
  patientId: string;
  title: string; // e.g. "Lipid Profile"
  department: string; // testing department that issued it
  reportDate: string; // YYYY-MM-DD the lab issued the report
  fileName: string;
  fileUrl: string; // /reports/... for sample files, idb:<id> for uploads
  fileType: string; // MIME type
  fileSize: number; // bytes
  uploadedBy: string;
  uploadedAt: string;
  notes?: string;
}

export interface Prescription {
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

// AI confidence for a value filled in by dictation
export interface FieldConfidence {
  score: number; // 0 to 100
  suggestedCorrection?: string;
}

// Everything captured by the "New Patient Chart" form
export interface ChartFormData {
  visitDate: string; // YYYY-MM-DD
  reasonForVisit: string;
  appointmentType: string;
  height: string;
  weight: string;
  bloodPressure: string;
  pulseRate: string;
  respiratoryRate: string;
  temperature: string;
  oxygenSaturation: string;
  symptoms: string[];
  durationOfSymptoms: string;
  severityLevel: string;
  additionalSymptomNotes: string;
  pastIllness: string;
  previousSurgeries: string;
  allergies: string;
  familyMedicalHistory: string;
  currentMedications: string;
  hemoglobin: string;
  vitaminD: string;
  bloodSugar: string;
  cholesterol: string;
  plateletCount: string;
  thyroid: string;
  primaryDiagnosis: string;
  secondaryDiagnosis: string;
  clinicalAssessment: string;
  prescriptions: Prescription[];
  doctorObservations: string;
  patientConditionNotes: string;
  additionalComments: string;
  nextVisitDate: string; // YYYY-MM-DD
  followUpInstructions: string;
  lifestyleAdvice: string;
}

export interface SavedChart {
  id: string;
  patientId: string;
  createdAt: string;
  lastModified: string;
  doctorName: string;
  data: ChartFormData;
  // Only fields filled in by dictation have an entry; typed-in values have none
  aiConfidence?: Partial<Record<TextFieldKey, FieldConfidence>>;
  // Fields deliberately emptied here; older charts' values must not show through
  clearedFields?: TextFieldKey[];
  consultation?: Consultation; // set when the chart came from a video visit
  transcript?: string; // what was dictated or captioned for this chart
}

export interface Consultation {
  startedAt: string;
  seconds: number;
}

// A value the assistant wrote into a chart draft
export interface AiFill {
  value: string;
  score: number;
  note?: string;
  evidence: string;
  settled?: boolean; // transcript was cleared; the value now behaves like a typed one
}

// An unsaved chart, kept per patient
export interface ChartDraft {
  form: ChartFormData;
  transcript: string;
  ai: Partial<Record<keyof ChartFormData, AiFill>>;
  rejected: Partial<Record<keyof ChartFormData, string>>;
  consultation?: Consultation;
}

export interface RecordChange {
  key: TextFieldKey;
  value: string;
  ai?: FieldConfidence;
}

// Single-value chart fields (everything except the symptom and medicine lists)
export type TextFieldKey = Exclude<
  keyof ChartFormData,
  'symptoms' | 'prescriptions'>;