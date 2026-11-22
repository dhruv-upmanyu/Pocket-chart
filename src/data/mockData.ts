import {
  Patient,
  Doctor,
  ActivityItem,
  ScheduleItem,
  Notification,
  ImagingRecord,
  LabReport,
  SavedChart,
  ChartFormData } from
'../types';
import { emptyChartForm } from '../lib/chartForm';

export const mockDoctors: Doctor[] = [
{
  id: 'd1',
  name: 'Dr. Sarah Chen',
  department: 'Cardiology',
  specialty: 'Interventional Cardiology',
  qualification: 'MD, FACC',
  yearsOfExperience: 15
},
{
  id: 'd2',
  name: 'Dr. Marcus Johnson',
  department: 'Neurology',
  specialty: 'Clinical Neurophysiology',
  qualification: 'MD, PhD',
  yearsOfExperience: 12
},
{
  id: 'd3',
  name: 'Dr. Emily Rodriguez',
  department: 'General Practice',
  specialty: 'Family Medicine',
  qualification: 'MD, FAAFP',
  yearsOfExperience: 8
}];


export const mockPatients: Patient[] = [
{
  id: 'P-10042',
  name: 'Eleanor Vance',
  age: 68,
  dob: '1956-03-12',
  gender: 'Female',
  bloodType: 'A+',
  assignedDoctorId: 'd1',
  lastUpdated: '2023-10-24T09:30:00Z',
  status: 'Review Needed',
  department: 'Cardiology'
},
{
  id: 'P-10043',
  name: 'James Holden',
  age: 42,
  dob: '1982-07-22',
  gender: 'Male',
  bloodType: 'O-',
  assignedDoctorId: 'd3',
  lastUpdated: '2023-10-24T10:15:00Z',
  status: 'Active',
  department: 'General Practice'
},
{
  id: 'P-10044',
  name: 'Amos Burton',
  age: 35,
  dob: '1989-11-05',
  gender: 'Male',
  bloodType: 'B+',
  assignedDoctorId: 'd2',
  lastUpdated: '2023-10-23T14:20:00Z',
  status: 'Active',
  department: 'Neurology'
},
{
  id: 'P-10045',
  name: 'Naomi Nagata',
  age: 29,
  dob: '1995-02-18',
  gender: 'Female',
  bloodType: 'AB+',
  assignedDoctorId: 'd1',
  lastUpdated: '2023-10-22T08:45:00Z',
  status: 'Archived',
  department: 'Cardiology'
},
{
  id: 'P-10046',
  name: 'Chrisjen Avasarala',
  age: 72,
  dob: '1952-09-30',
  gender: 'Female',
  bloodType: 'O+',
  assignedDoctorId: 'd3',
  lastUpdated: '2023-10-24T11:05:00Z',
  status: 'Review Needed',
  department: 'General Practice'
}];


export const mockActivities: ActivityItem[] = [
{
  id: 'a1',
  type: 'ai_correction',
  description:
  'AI suggested correction for Respiratory Rate on Patient P-10042',
  timestamp: '2023-10-24T09:31:00Z',
  userId: 'd1',
  patientId: 'P-10042'
},
{
  id: 'a2',
  type: 'chart_created',
  description: 'New chart created for James Holden',
  timestamp: '2023-10-24T10:15:00Z',
  userId: 'd3',
  patientId: 'P-10043'
},
{
  id: 'a3',
  type: 'lab_uploaded',
  description: 'Comprehensive Metabolic Panel results uploaded',
  timestamp: '2023-10-23T15:00:00Z',
  userId: 'system',
  patientId: 'P-10044'
},
{
  id: 'a4',
  type: 'imaging_uploaded',
  description: 'Chest X-Ray (PA/LAT) uploaded',
  timestamp: '2023-10-22T09:00:00Z',
  userId: 'system',
  patientId: 'P-10045'
},
{
  id: 'a5',
  type: 'field_updated',
  description: 'Blood pressure manually updated by Dr. Chen',
  timestamp: '2023-10-24T09:35:00Z',
  userId: 'd1',
  patientId: 'P-10042'
}];


export const mockSchedule: ScheduleItem[] = [
{
  id: 's1',
  patientId: 'P-10042',
  patientName: 'Eleanor Vance',
  dayOfWeek: 1,
  startTime: '09:00',
  endTime: '09:30',
  type: 'Consultation'
},
{
  id: 's2',
  patientId: 'P-10043',
  patientName: 'James Holden',
  dayOfWeek: 1,
  startTime: '10:00',
  endTime: '10:45',
  type: 'Follow-up'
},
{
  id: 's3',
  patientId: 'P-10044',
  patientName: 'Amos Burton',
  dayOfWeek: 2,
  startTime: '11:00',
  endTime: '11:30',
  type: 'Lab Review'
},
{
  id: 's4',
  patientId: 'P-10045',
  patientName: 'Naomi Nagata',
  dayOfWeek: 3,
  startTime: '14:00',
  endTime: '15:00',
  type: 'Procedure'
},
{
  id: 's5',
  patientId: 'P-10046',
  patientName: 'Chrisjen Avasarala',
  dayOfWeek: 4,
  startTime: '09:30',
  endTime: '10:00',
  type: 'Consultation'
},
{
  id: 's6',
  patientId: 'P-10042',
  patientName: 'Eleanor Vance',
  dayOfWeek: 5,
  startTime: '13:00',
  endTime: '13:30',
  type: 'Follow-up'
}];


export const mockNotifications: Notification[] = [
{
  id: 'n1',
  type: 'assignment',
  message: 'New patient Eleanor Vance (P-10042) has been assigned to you',
  timestamp: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
  isRead: false,
  patientId: 'P-10042'
},
{
  id: 'n2',
  type: 'update',
  message:
  'Patient James Holden (P-10043) profile updated: Blood pressure changed',
  timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
  isRead: false,
  patientId: 'P-10043'
},
{
  id: 'n3',
  type: 'assignment',
  message:
  'New patient Chrisjen Avasarala (P-10046) has been assigned to you',
  timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
  isRead: true,
  patientId: 'P-10046'
},
{
  id: 'n4',
  type: 'update',
  message: 'Patient Amos Burton (P-10044) lab results uploaded',
  timestamp: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
  isRead: true,
  patientId: 'P-10044'
}];


export const mockImaging: ImagingRecord[] = [
{
  id: 'i1',
  patientId: 'P-10042',
  type: 'Chest X-Ray (PA/LAT)',
  date: '2023-10-20T09:00:00Z',
  status: 'Completed',
  bodyPart: 'Chest',
  orderedBy: 'Dr. Sarah Chen',
  radiologist: 'Dr. Priya Nair',
  findings:
  'Heart size at the upper limit of normal. Lungs clear with no effusion or consolidation. Mild unfolding of the aorta.',
  impression: 'No acute heart or lung disease. Borderline enlarged heart.'
},
{
  id: 'i2',
  patientId: 'P-10042',
  type: 'MRI Brain',
  date: '2023-10-22T14:30:00Z',
  status: 'Pending',
  bodyPart: 'Head',
  orderedBy: 'Dr. Sarah Chen'
},
{
  id: 'i3',
  patientId: 'P-10043',
  type: 'Abdominal Ultrasound',
  date: '2023-10-24T08:30:00Z',
  status: 'Completed',
  bodyPart: 'Abdomen',
  orderedBy: 'Dr. Emily Rodriguez',
  radiologist: 'Dr. Priya Nair',
  findings:
  'Liver normal in size with mildly increased brightness. Gallbladder, pancreas, kidneys and spleen normal.',
  impression: 'Mild fatty liver (grade 1).'
},
{
  id: 'i4',
  patientId: 'P-10044',
  type: 'CT Head (non-contrast)',
  date: '2023-08-14T16:10:00Z',
  status: 'Completed',
  bodyPart: 'Head',
  orderedBy: 'Dr. Marcus Johnson',
  radiologist: 'Dr. Alan Brooks',
  findings:
  'No bleeding, swelling or skull fracture. Brain structures normal for age.',
  impression: 'Normal CT head.'
},
{
  id: 'i5',
  patientId: 'P-10044',
  type: 'MRI Brain (with and without contrast)',
  date: '2023-10-23T11:00:00Z',
  status: 'Completed',
  bodyPart: 'Head',
  orderedBy: 'Dr. Marcus Johnson',
  radiologist: 'Dr. Alan Brooks',
  findings:
  'Normal brain tissue. No white matter lesions, mass or abnormal enhancement. Sinuses clear.',
  impression: 'Normal MRI brain.'
},
{
  id: 'i6',
  patientId: 'P-10045',
  type: 'Echocardiogram (TTE)',
  date: '2023-10-05T10:00:00Z',
  status: 'Completed',
  bodyPart: 'Heart',
  orderedBy: 'Dr. Sarah Chen',
  radiologist: 'Dr. Sarah Chen',
  findings:
  'Structurally normal heart. Left ventricular ejection fraction 62%. No valve disease or fluid around the heart.',
  impression: 'Normal echocardiogram.'
},
{
  id: 'i7',
  patientId: 'P-10045',
  type: 'Chest X-Ray (PA/LAT)',
  date: '2023-10-22T09:00:00Z',
  status: 'Completed',
  bodyPart: 'Chest',
  orderedBy: 'Dr. Sarah Chen',
  radiologist: 'Dr. Priya Nair',
  findings: 'Lungs clear. Normal heart size. No fluid around the lungs.',
  impression: 'Normal chest X-ray.'
},
{
  id: 'i8',
  patientId: 'P-10046',
  type: 'X-Ray Right Knee (AP/LAT)',
  date: '2023-10-24T10:30:00Z',
  status: 'Completed',
  bodyPart: 'Right knee',
  orderedBy: 'Dr. Emily Rodriguez',
  radiologist: 'Dr. Alan Brooks',
  findings:
  'Moderate narrowing of the inner joint space with small bone spurs. No fracture or joint fluid.',
  impression: 'Moderate osteoarthritis of the right knee.'
},
{
  id: 'i9',
  patientId: 'P-10046',
  type: 'DEXA Bone Density Scan',
  date: '2023-10-26T09:00:00Z',
  status: 'Pending',
  bodyPart: 'Hip and lower spine',
  orderedBy: 'Dr. Emily Rodriguez'
}];


// Sample report files live in public/reports/ (see scripts/generate-sample-reports.mjs)
export const mockLabReports: LabReport[] = [
{
  id: 'lr1',
  patientId: 'P-10042',
  title: 'Comprehensive Metabolic Panel',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-21',
  fileName: 'P-10042-comprehensive-metabolic-panel.pdf',
  fileUrl: '/reports/P-10042-comprehensive-metabolic-panel.pdf',
  fileType: 'application/pdf',
  fileSize: 7262,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-21T11:45:00Z'
},
{
  id: 'lr2',
  patientId: 'P-10042',
  title: 'Vitamin D, 25-Hydroxy',
  department: 'Endocrinology & Immunoassay',
  reportDate: '2023-10-21',
  fileName: 'P-10042-vitamin-d.pdf',
  fileUrl: '/reports/P-10042-vitamin-d.pdf',
  fileType: 'application/pdf',
  fileSize: 3770,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-21T11:45:00Z'
},
{
  id: 'lr3',
  patientId: 'P-10042',
  title: 'Lipid Profile',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-21',
  fileName: 'P-10042-lipid-profile.pdf',
  fileUrl: '/reports/P-10042-lipid-profile.pdf',
  fileType: 'application/pdf',
  fileSize: 5149,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-21T11:45:00Z'
},
{
  id: 'lr4',
  patientId: 'P-10043',
  title: 'Lipid Profile',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-23',
  fileName: 'P-10043-lipid-profile.pdf',
  fileUrl: '/reports/P-10043-lipid-profile.pdf',
  fileType: 'application/pdf',
  fileSize: 5285,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-23T11:45:00Z'
},
{
  id: 'lr5',
  patientId: 'P-10043',
  title: 'HbA1c (Glycated Hemoglobin)',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-23',
  fileName: 'P-10043-hba1c.pdf',
  fileUrl: '/reports/P-10043-hba1c.pdf',
  fileType: 'application/pdf',
  fileSize: 3946,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-23T11:45:00Z'
},
{
  id: 'lr6',
  patientId: 'P-10043',
  title: 'Thyroid Profile',
  department: 'Endocrinology & Immunoassay',
  reportDate: '2023-10-23',
  fileName: 'P-10043-thyroid-profile.pdf',
  fileUrl: '/reports/P-10043-thyroid-profile.pdf',
  fileType: 'application/pdf',
  fileSize: 4151,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-23T11:45:00Z'
},
{
  id: 'lr7',
  patientId: 'P-10044',
  title: 'Comprehensive Metabolic Panel',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-23',
  fileName: 'P-10044-comprehensive-metabolic-panel.pdf',
  fileUrl: '/reports/P-10044-comprehensive-metabolic-panel.pdf',
  fileType: 'application/pdf',
  fileSize: 7079,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-23T11:45:00Z'
},
{
  id: 'lr8',
  patientId: 'P-10044',
  title: 'Complete Blood Count (CBC)',
  department: 'Hematology',
  reportDate: '2023-10-23',
  fileName: 'P-10044-complete-blood-count.pdf',
  fileUrl: '/reports/P-10044-complete-blood-count.pdf',
  fileType: 'application/pdf',
  fileSize: 5212,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-23T11:45:00Z'
},
{
  id: 'lr9',
  patientId: 'P-10044',
  title: 'Vitamin B12 & Vitamin D',
  department: 'Endocrinology & Immunoassay',
  reportDate: '2023-10-23',
  fileName: 'P-10044-vitamin-b12-and-d.pdf',
  fileUrl: '/reports/P-10044-vitamin-b12-and-d.pdf',
  fileType: 'application/pdf',
  fileSize: 4004,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-23T11:45:00Z'
},
{
  id: 'lr10',
  patientId: 'P-10045',
  title: 'Cardiac Markers',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-05',
  fileName: 'P-10045-cardiac-markers.pdf',
  fileUrl: '/reports/P-10045-cardiac-markers.pdf',
  fileType: 'application/pdf',
  fileSize: 4189,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-05T11:45:00Z'
},
{
  id: 'lr11',
  patientId: 'P-10045',
  title: 'Electrolytes & Thyroid Function',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-05',
  fileName: 'P-10045-electrolytes-and-thyroid.pdf',
  fileUrl: '/reports/P-10045-electrolytes-and-thyroid.pdf',
  fileType: 'application/pdf',
  fileSize: 4971,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-05T11:45:00Z'
},
{
  id: 'lr12',
  patientId: 'P-10045',
  title: 'Complete Blood Count (CBC)',
  department: 'Hematology',
  reportDate: '2023-10-05',
  fileName: 'P-10045-complete-blood-count.pdf',
  fileUrl: '/reports/P-10045-complete-blood-count.pdf',
  fileType: 'application/pdf',
  fileSize: 5478,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-05T11:45:00Z'
},
{
  id: 'lr13',
  patientId: 'P-10046',
  title: 'Diabetes Panel',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-20',
  fileName: 'P-10046-diabetes-panel.pdf',
  fileUrl: '/reports/P-10046-diabetes-panel.pdf',
  fileType: 'application/pdf',
  fileSize: 4356,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-20T11:45:00Z'
},
{
  id: 'lr14',
  patientId: 'P-10046',
  title: 'Kidney Function Test',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-20',
  fileName: 'P-10046-kidney-function.pdf',
  fileUrl: '/reports/P-10046-kidney-function.pdf',
  fileType: 'application/pdf',
  fileSize: 4786,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-20T11:45:00Z'
},
{
  id: 'lr15',
  patientId: 'P-10046',
  title: 'Thyroid Profile',
  department: 'Endocrinology & Immunoassay',
  reportDate: '2023-10-20',
  fileName: 'P-10046-thyroid-profile.pdf',
  fileUrl: '/reports/P-10046-thyroid-profile.pdf',
  fileType: 'application/pdf',
  fileSize: 4018,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-20T11:45:00Z'
},
{
  id: 'lr16',
  patientId: 'P-10046',
  title: 'Lipid Profile',
  department: 'Clinical Biochemistry',
  reportDate: '2023-10-20',
  fileName: 'P-10046-lipid-profile.pdf',
  fileUrl: '/reports/P-10046-lipid-profile.pdf',
  fileType: 'application/pdf',
  fileSize: 4706,
  uploadedBy: 'Admin User',
  uploadedAt: '2023-10-20T11:45:00Z'
}];


// Previous charts only list what was filled in; everything else stays blank
// (shown as "-" in the chart viewer).
const chartData = (data: Partial<ChartFormData>): ChartFormData => ({
  ...emptyChartForm(''),
  symptoms: [],
  prescriptions: [],
  ...data
});

// Each patient's newest chart only records this visit's findings; the medical
// record falls back to earlier charts for everything else.
export const mockSavedCharts: SavedChart[] = [
{
  id: 'sc11',
  patientId: 'P-10042',
  createdAt: '2023-10-24T09:30:00Z',
  lastModified: '2023-10-24T09:35:00Z',
  doctorName: 'Dr. Sarah Chen',
  data: chartData({
    visitDate: '2023-10-24',
    reasonForVisit:
    'Patient reports intermittent chest pain and shortness of breath during mild exertion over the past 2 weeks.',
    appointmentType: 'Follow-up',
    bloodPressure: '128/82',
    pulseRate: '78',
    temperature: '37.0',
    oxygenSaturation: '97',
    symptoms: ['Chest pain on exertion', 'Shortness of breath'],
    durationOfSymptoms: '2 weeks',
    severityLevel: 'Moderate',
    vitaminD: '24 ng/mL',
    primaryDiagnosis: 'Suspected stable angina',
    secondaryDiagnosis: 'Vitamin D deficiency',
    prescriptions: [
    {
      medicineName: 'Nitroglycerin (sublingual)',
      dosage: '0.4 mg',
      frequency: 'At onset of chest pain, up to 3 doses 5 minutes apart',
      duration: 'As needed',
      instructions: 'Call emergency services if pain lasts over 15 minutes'
    }],

    doctorObservations:
    'Patient appears anxious. Recommended stress test and updated ECG. Prescribed sublingual nitroglycerin for acute episodes.',
    nextVisitDate: '2023-11-07',
    followUpInstructions:
    'Treadmill stress test and repeat ECG before the next visit.'
  }),
  aiConfidence: {
    pulseRate: { score: 96 },
    bloodPressure: { score: 91 },
    oxygenSaturation: { score: 94 },
    temperature: { score: 99 },
    vitaminD: { score: 98 } // matches the lab report (24, low)
  }
},
{
  id: 'sc1',
  patientId: 'P-10042',
  createdAt: '2023-09-15T10:00:00Z',
  lastModified: '2023-09-15T10:30:00Z',
  doctorName: 'Dr. Sarah Chen',
  data: chartData({
    visitDate: '2023-09-15',
    reasonForVisit: 'Routine follow-up for hypertension.',
    appointmentType: 'Follow-up',
    height: '162',
    weight: '70',
    bloodPressure: '135/85',
    pulseRate: '82',
    respiratoryRate: '16',
    temperature: '36.8',
    oxygenSaturation: '97',
    symptoms: ['Occasional morning headache', 'Mild ankle swelling'],
    durationOfSymptoms: '3 weeks',
    severityLevel: 'Mild',
    pastIllness: 'High blood pressure (since 2015); high cholesterol',
    previousSurgeries: 'Gallbladder removal (2008)',
    allergies: 'Penicillin (skin rash)',
    familyMedicalHistory:
    'Father: heart attack at 62. Mother: type 2 diabetes.',
    currentMedications:
    'Amlodipine 5 mg once daily; Atorvastatin 20 mg at night',
    hemoglobin: '12.8 g/dL',
    bloodSugar: '104 mg/dL (fasting)',
    cholesterol: '212 mg/dL',
    primaryDiagnosis: 'Essential hypertension',
    secondaryDiagnosis: 'High cholesterol (hypercholesterolemia)',
    clinicalAssessment:
    'Blood pressure slightly above target but improving. Mild ankle swelling is a likely side effect of amlodipine. No signs of heart failure.',
    prescriptions: [
    {
      medicineName: 'Amlodipine',
      dosage: '5 mg',
      frequency: 'Once daily (morning)',
      duration: '3 months',
      instructions: 'Take at the same time every day'
    },
    {
      medicineName: 'Atorvastatin',
      dosage: '20 mg',
      frequency: 'Once daily (night)',
      duration: '3 months',
      instructions: 'Report any muscle pain'
    }],

    doctorObservations: 'Patient stable. Continue current medication.',
    patientConditionNotes: 'Alert and comfortable. Slight swelling at both ankles.',
    nextVisitDate: '2023-10-24',
    followUpInstructions:
    'Bring home blood pressure readings to the next visit.',
    lifestyleAdvice:
    'Keep salt under 5 g a day and walk 30 minutes, 5 days a week.'
  })
},
{
  id: 'sc2',
  patientId: 'P-10042',
  createdAt: '2023-06-10T14:00:00Z',
  lastModified: '2023-06-10T14:15:00Z',
  doctorName: 'Dr. Sarah Chen',
  data: chartData({
    visitDate: '2023-06-10',
    reasonForVisit: 'Patient reported mild dizziness.',
    appointmentType: 'New',
    height: '162',
    weight: '71',
    bloodPressure: '140/90',
    pulseRate: '88',
    respiratoryRate: '18',
    temperature: '36.9',
    oxygenSaturation: '96',
    symptoms: ['Dizziness on standing up', 'Tiredness'],
    durationOfSymptoms: '1 week',
    severityLevel: 'Mild',
    additionalSymptomNotes:
    'Episodes last under a minute. No fainting or chest pain.',
    pastIllness: 'High blood pressure (since 2015)',
    previousSurgeries: 'Gallbladder removal (2008)',
    allergies: 'Penicillin (skin rash)',
    currentMedications: 'Amlodipine 5 mg once daily',
    hemoglobin: '12.5 g/dL',
    bloodSugar: '98 mg/dL (random)',
    plateletCount: '245,000 /µL',
    thyroid: '2.1 mIU/L',
    primaryDiagnosis: 'Dizziness on standing (orthostatic)',
    clinicalAssessment:
    'Systolic pressure drops 15 mmHg on standing. Likely mild dehydration together with the timing of blood pressure medication.',
    doctorObservations: 'Advised to monitor BP daily.',
    nextVisitDate: '2023-09-15',
    followUpInstructions:
    'Check blood pressure every morning and keep a log. Come back sooner if you faint.',
    lifestyleAdvice: 'Drink 2 to 2.5 litres of water a day and stand up slowly.'
  })
},
{
  id: 'sc12',
  patientId: 'P-10043',
  createdAt: '2023-10-24T10:15:00Z',
  lastModified: '2023-10-24T10:40:00Z',
  doctorName: 'Dr. Emily Rodriguez',
  data: chartData({
    visitDate: '2023-10-24',
    reasonForVisit:
    'Annual physical. Reports persistent tiredness and poor sleep for about a month; no chest pain or breathlessness.',
    appointmentType: 'Follow-up',
    weight: '188',
    bloodPressure: '130/85',
    pulseRate: '72',
    temperature: '36.8',
    oxygenSaturation: '98',
    symptoms: ['Tiredness', 'Poor sleep'],
    durationOfSymptoms: '1 month',
    severityLevel: 'Mild',
    cholesterol: 'LDL 160 mg/dL, HDL 38 mg/dL',
    primaryDiagnosis: 'High LDL cholesterol with low HDL',
    doctorObservations:
    'Lipid panel shows raised LDL and low HDL. Discussed diet and exercise; review statin therapy at the 3-month recheck if LDL stays above target. Sleep hygiene advice given.',
    nextVisitDate: '2024-01-24',
    followUpInstructions: 'Repeat fasting lipid panel in 3 months.'
  }),
  aiConfidence: {
    pulseRate: { score: 97 },
    bloodPressure: { score: 93 },
    oxygenSaturation: { score: 98 },
    temperature: { score: 99 },
    cholesterol: { score: 85 },
    weight: { score: 64, suggestedCorrection: '88' }
  }
},
{
  id: 'sc3',
  patientId: 'P-10043',
  createdAt: '2023-04-18T09:15:00Z',
  lastModified: '2023-04-18T09:50:00Z',
  doctorName: 'Dr. Emily Rodriguez',
  data: chartData({
    visitDate: '2023-04-18',
    reasonForVisit: 'Annual health check-up.',
    appointmentType: 'Follow-up',
    height: '180',
    weight: '86',
    bloodPressure: '128/82',
    pulseRate: '70',
    respiratoryRate: '14',
    temperature: '36.6',
    oxygenSaturation: '98',
    severityLevel: 'Mild',
    additionalSymptomNotes: 'No complaints today.',
    pastIllness: 'Childhood asthma (resolved)',
    previousSurgeries: 'Appendix removal (2004)',
    allergies: 'None known',
    familyMedicalHistory: 'Father: high cholesterol and stroke at 68.',
    currentMedications: 'None',
    hemoglobin: '15.2 g/dL',
    vitaminD: '28 ng/mL',
    bloodSugar: '92 mg/dL (fasting)',
    cholesterol: 'Total 224 mg/dL, LDL 142 mg/dL',
    plateletCount: '260,000 /µL',
    thyroid: '1.9 mIU/L',
    primaryDiagnosis: 'Borderline high cholesterol',
    secondaryDiagnosis: 'Mild vitamin D insufficiency',
    clinicalAssessment:
    'Healthy adult with raised LDL and a family history of stroke. Lifestyle changes first; recheck lipids in 6 months.',
    prescriptions: [
    {
      medicineName: 'Vitamin D3 (cholecalciferol)',
      dosage: '1000 IU',
      frequency: 'Once daily',
      duration: '3 months',
      instructions: 'Take with food'
    }],

    doctorObservations: 'Fit and well. BMI slightly above normal.',
    patientConditionNotes: 'Good general condition.',
    additionalComments:
    'Works night shifts, which affects meal timing and sleep.',
    nextVisitDate: '2023-10-23',
    followUpInstructions: 'Fasting lipid panel before the next visit.',
    lifestyleAdvice:
    'Cut down on fried food and red meat; aim for 150 minutes of exercise a week.'
  })
},
{
  id: 'sc4',
  patientId: 'P-10043',
  createdAt: '2022-11-02T15:40:00Z',
  lastModified: '2022-11-02T16:05:00Z',
  doctorName: 'Dr. Emily Rodriguez',
  data: chartData({
    visitDate: '2022-11-02',
    reasonForVisit: 'Lower back pain after lifting a heavy box.',
    appointmentType: 'New',
    weight: '85',
    bloodPressure: '124/80',
    pulseRate: '76',
    temperature: '36.7',
    symptoms: ['Lower back pain', 'Stiffness in the morning'],
    durationOfSymptoms: '2 days',
    severityLevel: 'Moderate',
    allergies: 'None known',
    currentMedications: 'None',
    primaryDiagnosis: 'Acute lower back muscle strain',
    clinicalAssessment:
    'Muscle spasm on the right side of the lower back. No leg weakness or numbness, so no sign of nerve involvement.',
    prescriptions: [
    {
      medicineName: 'Ibuprofen',
      dosage: '400 mg',
      frequency: 'Three times a day after meals',
      duration: '5 days',
      instructions: 'Stop if stomach pain occurs'
    },
    {
      medicineName: 'Methocarbamol',
      dosage: '500 mg',
      frequency: 'Twice a day',
      duration: '5 days',
      instructions: 'May cause drowsiness - avoid driving'
    }],

    doctorObservations:
    'Tender over the right lower back muscles. Straight leg raise test negative.',
    followUpInstructions:
    'Return if pain spreads down the leg or has not improved in 2 weeks.',
    lifestyleAdvice:
    'Stay gently active; apply heat for 15 minutes 3 times a day.'
  })
},
{
  id: 'sc13',
  patientId: 'P-10044',
  createdAt: '2023-10-23T14:20:00Z',
  lastModified: '2023-10-23T14:50:00Z',
  doctorName: 'Dr. Marcus Johnson',
  data: chartData({
    visitDate: '2023-10-23',
    reasonForVisit:
    'Recurrent throbbing left-sided headaches 3-4 times a week for 2 months, with sensitivity to light and nausea.',
    appointmentType: 'Follow-up',
    bloodPressure: '122/78',
    pulseRate: '68',
    respiratoryRate: '60',
    temperature: '36.9',
    oxygenSaturation: '99',
    symptoms: [
    'Throbbing left-sided headache',
    'Sensitivity to light',
    'Nausea'],

    durationOfSymptoms: '2 months',
    severityLevel: 'Moderate',
    additionalSymptomNotes: 'Pain score 7/10 during attacks.',
    vitaminD: '18 ng/mL',
    primaryDiagnosis: 'Migraine without aura',
    doctorObservations:
    'Presentation consistent with migraine without aura. Neurological exam normal; MRI brain unremarkable. Continue propranolol for prevention and keep a headache diary.',
    nextVisitDate: '2024-01-15',
    followUpInstructions: 'Bring the headache diary to the next visit.'
  }),
  aiConfidence: {
    pulseRate: { score: 98 },
    bloodPressure: { score: 96 },
    oxygenSaturation: { score: 97 },
    temperature: { score: 99 },
    respiratoryRate: { score: 58, suggestedCorrection: '16' }
  }
},
{
  id: 'sc5',
  patientId: 'P-10044',
  createdAt: '2023-09-20T13:00:00Z',
  lastModified: '2023-09-20T13:40:00Z',
  doctorName: 'Dr. Marcus Johnson',
  data: chartData({
    visitDate: '2023-09-20',
    reasonForVisit: 'Headaches becoming more frequent.',
    appointmentType: 'Follow-up',
    height: '183',
    weight: '84',
    bloodPressure: '124/80',
    pulseRate: '66',
    respiratoryRate: '14',
    temperature: '36.7',
    oxygenSaturation: '99',
    symptoms: [
    'Throbbing left-sided headache',
    'Sensitivity to light',
    'Nausea'],

    durationOfSymptoms: '6 weeks',
    severityLevel: 'Moderate',
    additionalSymptomNotes:
    'Headaches last 4-6 hours and are worse after poor sleep.',
    pastIllness: 'Minor head injury (August 2023), fully recovered',
    previousSurgeries: 'None',
    allergies: 'Sulfa drugs',
    familyMedicalHistory: 'Mother has migraines.',
    currentMedications: 'Ibuprofen 400 mg as needed',
    hemoglobin: '14.9 g/dL',
    bloodSugar: '90 mg/dL (random)',
    primaryDiagnosis: 'Migraine without aura',
    secondaryDiagnosis: 'Possible medication-overuse headache',
    clinicalAssessment:
    'Typical migraine pattern. Taking painkillers more than 10 days a month, which can make headaches worse. Normal neurological exam.',
    prescriptions: [
    {
      medicineName: 'Propranolol',
      dosage: '40 mg',
      frequency: 'Twice daily',
      duration: '3 months',
      instructions: 'Do not stop suddenly'
    },
    {
      medicineName: 'Sumatriptan',
      dosage: '50 mg',
      frequency: 'At headache onset (max 2 a day)',
      duration: 'As needed',
      instructions: 'Use on no more than 2 days a week'
    }],

    doctorObservations: 'Neurological exam normal. No warning signs.',
    patientConditionNotes: 'Looks tired; reports poor sleep.',
    nextVisitDate: '2023-10-23',
    followUpInstructions:
    'Keep a headache diary. MRI brain booked to rule out other causes.',
    lifestyleAdvice:
    'Regular sleep times, limit caffeine and do not skip meals.'
  })
},
{
  id: 'sc6',
  patientId: 'P-10044',
  createdAt: '2023-08-14T15:30:00Z',
  lastModified: '2023-08-14T17:00:00Z',
  doctorName: 'Dr. Marcus Johnson',
  data: chartData({
    visitDate: '2023-08-14',
    reasonForVisit: 'Minor head injury - hit head during a fall.',
    appointmentType: 'New',
    bloodPressure: '132/84',
    pulseRate: '88',
    respiratoryRate: '16',
    temperature: '36.8',
    oxygenSaturation: '98',
    symptoms: ['Headache', 'Brief dizziness'],
    durationOfSymptoms: '2 hours (since the injury)',
    severityLevel: 'Mild',
    additionalSymptomNotes:
    'No loss of consciousness, vomiting or vision changes.',
    allergies: 'Sulfa drugs',
    currentMedications: 'None',
    primaryDiagnosis: 'Minor head injury (concussion)',
    clinicalAssessment:
    'GCS 15/15. Small bruise on the right forehead. CT head normal.',
    prescriptions: [
    {
      medicineName: 'Paracetamol',
      dosage: '500 mg',
      frequency: 'Every 6 hours as needed',
      duration: '3 days',
      instructions: 'Maximum 4 doses a day'
    }],

    doctorObservations: 'Alert and oriented. Pupils equal and reactive.',
    followUpInstructions:
    'Someone should stay with the patient for 24 hours. Return at once if vomiting, confusion or a worsening headache occurs.',
    lifestyleAdvice: 'Rest from sport and screens for 48 hours.'
  })
},
{
  id: 'sc14',
  patientId: 'P-10045',
  createdAt: '2023-10-22T08:45:00Z',
  lastModified: '2023-10-22T09:10:00Z',
  doctorName: 'Dr. Sarah Chen',
  data: chartData({
    visitDate: '2023-10-22',
    reasonForVisit:
    'Episodes of sudden fast heartbeat lasting 5-10 minutes, 2-3 times a month, with lightheadedness.',
    appointmentType: 'Follow-up',
    bloodPressure: '112/70',
    pulseRate: '47',
    temperature: '36.7',
    oxygenSaturation: '99',
    symptoms: ['Palpitations', 'Lightheadedness'],
    durationOfSymptoms: '5 months',
    severityLevel: 'Mild',
    primaryDiagnosis: 'Supraventricular tachycardia (SVT), episodic',
    doctorObservations:
    'Holter monitor recorded short runs of supraventricular tachycardia. Echocardiogram normal. Taught vagal maneuvers and referred to electrophysiology. Chart archived after the referral was completed.'
  }),
  aiConfidence: {
    pulseRate: { score: 64, suggestedCorrection: '74' },
    bloodPressure: { score: 97 },
    oxygenSaturation: { score: 99 },
    temperature: { score: 98 }
  }
},
{
  id: 'sc7',
  patientId: 'P-10045',
  createdAt: '2023-10-05T11:00:00Z',
  lastModified: '2023-10-05T11:35:00Z',
  doctorName: 'Dr. Sarah Chen',
  data: chartData({
    visitDate: '2023-10-05',
    reasonForVisit: 'Review of Holter monitor and echo results.',
    appointmentType: 'Follow-up',
    height: '168',
    weight: '58',
    bloodPressure: '110/70',
    pulseRate: '72',
    respiratoryRate: '14',
    temperature: '36.6',
    oxygenSaturation: '99',
    symptoms: ['Palpitations'],
    durationOfSymptoms: '4 months',
    severityLevel: 'Mild',
    additionalSymptomNotes:
    'Two short episodes since the last visit, both stopped on their own.',
    pastIllness: 'None significant',
    previousSurgeries: 'None',
    allergies: 'None known',
    familyMedicalHistory:
    'No family history of heart disease or sudden death.',
    currentMedications: 'None',
    hemoglobin: '11.2 g/dL',
    thyroid: '2.4 mIU/L',
    primaryDiagnosis: 'Supraventricular tachycardia (SVT), episodic',
    secondaryDiagnosis: 'Mild iron-deficiency anemia',
    clinicalAssessment:
    'Holter recorded 3 short runs of SVT (up to 180 bpm). Echocardiogram normal. Low hemoglobin may make symptoms worse.',
    prescriptions: [
    {
      medicineName: 'Ferrous sulfate',
      dosage: '200 mg',
      frequency: 'Once daily',
      duration: '3 months',
      instructions: 'Take with orange juice, not with tea'
    }],

    doctorObservations: 'Taught vagal maneuvers to stop episodes.',
    patientConditionNotes: 'Well; prefers to avoid long-term medication.',
    additionalComments:
    'Referred to electrophysiology to discuss catheter ablation.',
    nextVisitDate: '2023-11-20',
    followUpInstructions:
    'Go to the emergency department if an episode lasts over 20 minutes or causes chest pain or fainting.',
    lifestyleAdvice: 'Limit caffeine and energy drinks; stay well hydrated.'
  })
},
{
  id: 'sc8',
  patientId: 'P-10045',
  createdAt: '2023-09-12T09:45:00Z',
  lastModified: '2023-09-12T10:10:00Z',
  doctorName: 'Dr. Sarah Chen',
  data: chartData({
    visitDate: '2023-09-12',
    reasonForVisit: 'Palpitations and lightheadedness.',
    appointmentType: 'New',
    height: '168',
    weight: '58',
    bloodPressure: '114/72',
    pulseRate: '96',
    respiratoryRate: '16',
    temperature: '36.7',
    oxygenSaturation: '99',
    symptoms: [
    'Sudden fast heartbeat',
    'Lightheadedness',
    'Shortness of breath during episodes'],

    durationOfSymptoms: '3 months',
    severityLevel: 'Moderate',
    allergies: 'None known',
    currentMedications: 'None',
    primaryDiagnosis: 'Palpitations - cause to be confirmed',
    clinicalAssessment:
    'Resting ECG normal between episodes. Pattern suggests an intermittent fast heart rhythm; needs 48-hour Holter monitoring.',
    doctorObservations: 'Heart sounds normal, no murmur.',
    nextVisitDate: '2023-10-05',
    followUpInstructions:
    '48-hour Holter monitor, echocardiogram and blood tests before the next visit.'
  })
},
{
  id: 'sc15',
  patientId: 'P-10046',
  createdAt: '2023-10-24T11:05:00Z',
  lastModified: '2023-10-24T11:30:00Z',
  doctorName: 'Dr. Emily Rodriguez',
  data: chartData({
    visitDate: '2023-10-24',
    reasonForVisit:
    'Diabetes follow-up. Reports increased thirst and right knee pain when climbing stairs.',
    appointmentType: 'Follow-up',
    weight: '71',
    bloodPressure: '138/84',
    pulseRate: '80',
    temperature: '36.7',
    oxygenSaturation: '96',
    symptoms: ['Increased thirst', 'Right knee pain on stairs'],
    durationOfSymptoms: '1 month',
    severityLevel: 'Moderate',
    bloodSugar: '126 mg/dL (fasting)',
    primaryDiagnosis: 'Type 2 diabetes - not at target',
    secondaryDiagnosis: 'Osteoarthritis of the right knee',
    prescriptions: [
    {
      medicineName: 'Metformin',
      dosage: '1000 mg',
      frequency: 'Twice daily with meals',
      duration: '3 months',
      instructions: 'Dose increased from 500 mg'
    },
    {
      medicineName: 'Paracetamol',
      dosage: '500 mg',
      frequency: 'Up to 3 times a day as needed',
      duration: '1 month',
      instructions: 'For knee pain'
    }],

    doctorObservations:
    'HbA1c above target - metformin increased and referred to diabetes educator. Knee pain consistent with osteoarthritis; paracetamol as needed and physiotherapy referral. TSH mildly raised - repeat in 6 weeks.',
    nextVisitDate: '2023-12-05',
    followUpInstructions: 'Repeat HbA1c and thyroid test in 6 weeks.'
  }),
  aiConfidence: {
    pulseRate: { score: 96 },
    bloodPressure: { score: 92 },
    oxygenSaturation: { score: 95 },
    temperature: { score: 99 },
    bloodSugar: { score: 71, suggestedCorrection: '162 mg/dL (fasting)' },
    weight: { score: 94 }
  }
},
{
  id: 'sc9',
  patientId: 'P-10046',
  createdAt: '2023-07-18T10:20:00Z',
  lastModified: '2023-07-18T11:00:00Z',
  doctorName: 'Dr. Emily Rodriguez',
  data: chartData({
    visitDate: '2023-07-18',
    reasonForVisit: 'Diabetes review - 3-month follow-up.',
    appointmentType: 'Follow-up',
    height: '157',
    weight: '72',
    bloodPressure: '136/82',
    pulseRate: '78',
    respiratoryRate: '16',
    temperature: '36.5',
    oxygenSaturation: '96',
    symptoms: ['Tingling in both feet'],
    durationOfSymptoms: '2 months',
    severityLevel: 'Mild',
    pastIllness: 'Type 2 diabetes (since 2012); underactive thyroid',
    previousSurgeries: 'Cataract surgery, left eye (2019)',
    allergies: 'Aspirin (causes stomach upset)',
    familyMedicalHistory: 'Brother: type 2 diabetes. Mother: osteoporosis.',
    currentMedications:
    'Metformin 500 mg twice daily; Levothyroxine 50 mcg once daily',
    hemoglobin: '12.9 g/dL',
    vitaminD: '31 ng/mL',
    bloodSugar: '148 mg/dL (fasting)',
    cholesterol: 'LDL 102 mg/dL',
    thyroid: '3.8 mIU/L',
    primaryDiagnosis: 'Type 2 diabetes - not at target',
    secondaryDiagnosis: 'Early diabetic nerve damage in the feet',
    clinicalAssessment:
    'HbA1c 7.6%. Reduced vibration sense in both big toes. Foot pulses present.',
    prescriptions: [
    {
      medicineName: 'Metformin',
      dosage: '500 mg',
      frequency: 'Twice daily with meals',
      duration: '3 months',
      instructions: 'Take with breakfast and dinner'
    },
    {
      medicineName: 'Levothyroxine',
      dosage: '50 mcg',
      frequency: 'Once daily',
      duration: '3 months',
      instructions: 'Take on an empty stomach, 30 minutes before breakfast'
    }],

    doctorObservations: 'Feet checked: no ulcers. Mild loss of sensation.',
    patientConditionNotes: 'Independent and walks daily.',
    additionalComments: 'Annual eye screening due in October.',
    nextVisitDate: '2023-10-24',
    followUpInstructions:
    'Repeat HbA1c, kidney function and thyroid test before the next visit.',
    lifestyleAdvice: 'Cut down on sweets and white rice; check feet every day.'
  })
},
{
  id: 'sc10',
  patientId: 'P-10046',
  createdAt: '2023-04-11T14:10:00Z',
  lastModified: '2023-04-11T14:30:00Z',
  doctorName: 'Dr. Emily Rodriguez',
  data: chartData({
    visitDate: '2023-04-11',
    reasonForVisit: 'Cough and mild fever for 4 days.',
    appointmentType: 'New',
    bloodPressure: '130/80',
    pulseRate: '92',
    respiratoryRate: '20',
    temperature: '38.1',
    oxygenSaturation: '94',
    symptoms: ['Dry cough', 'Mild fever', 'Sore throat'],
    durationOfSymptoms: '4 days',
    severityLevel: 'Mild',
    allergies: 'Aspirin (causes stomach upset)',
    currentMedications:
    'Metformin 500 mg twice daily; Levothyroxine 50 mcg once daily',
    primaryDiagnosis: 'Viral upper respiratory tract infection',
    clinicalAssessment:
    'Chest clear on listening. Oxygen level slightly low but stable. No signs of pneumonia.',
    prescriptions: [
    {
      medicineName: 'Paracetamol',
      dosage: '500 mg',
      frequency: 'Every 6 hours as needed',
      duration: '5 days',
      instructions: 'Maximum 4 doses a day'
    }],

    doctorObservations: 'Throat red, no pus. Chest clear.',
    followUpInstructions:
    'Return if breathing gets worse, the fever lasts 3 more days, or blood sugar stays above 250 mg/dL.',
    lifestyleAdvice:
    'Rest, drink plenty of fluids and check blood sugar twice a day while unwell.'
  })
}];