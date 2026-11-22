import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { PencilIcon, PlusIcon, PrinterIcon, SaveIcon, XIcon } from 'lucide-react';
import { toast } from 'sonner';
import {
  ChartFormData,
  Patient,
  Prescription,
  SavedChart,
  TextFieldKey } from
'../types';
import { useData } from '../lib/store';
import { ChartHistory } from './ChartHistory';
import { formErrors } from '../lib/clinical';
import {
  ageFromDob,
  calcBmi,
  cleanChartForm,
  emptyPrescription,
  formatDateOnly } from
'../lib/chartForm';

interface FieldOptions {
  input?: 'text' | 'textarea' | 'date' | 'number';
  options?: string[];
}

const PRESCRIPTION_FIELDS: [keyof Prescription, string][] = [
['medicineName', 'Medicine Name'],
['dosage', 'Dosage'],
['frequency', 'Frequency'],
['duration', 'Duration'],
['instructions', 'Special Instructions']];


const inputClass =
'w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

// Shows "-" for anything left blank
const show = (value?: string) => value && value.trim() ? value : '-';

const Section = ({
  number,
  title,
  children



}: {number: number;title: string;children: React.ReactNode;}) =>
<div className="rounded-xl border border-slate-200 overflow-hidden">
    <div className="bg-slate-100 px-5 py-3 border-b border-slate-200">
      <h3 className="font-semibold text-slate-900 flex items-center gap-2">
        <span className="flex items-center justify-center h-6 w-6 rounded-full bg-blue-600 text-white text-xs">
          {number}
        </span>
        {title}
      </h3>
    </div>
    <div>{children}</div>
  </div>;

const Row = ({
  label,
  children


}: {label: string;children: React.ReactNode;}) =>
<div className="flex border-b border-slate-100 last:border-b-0">
    <div className="w-1/3 px-5 py-3 bg-slate-50/50 text-sm font-medium text-slate-700 border-r border-slate-100">
      {label}
    </div>
    <div className="w-2/3 px-5 py-3 text-sm text-slate-900 whitespace-pre-wrap break-words">
      {children}
    </div>
  </div>;

interface ChartDetailsModalProps {
  chart: SavedChart;
  patient: Patient;
  onClose: () => void;
  onSave: (chart: SavedChart) => Promise<boolean>;
}

export function ChartDetailsModal({
  chart,
  patient,
  onClose,
  onSave
}: ChartDetailsModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<ChartFormData>(chart.data);
  const data = isEditing ? draft : chart.data;
  const doctor = useData().doctors.find((d) => d.id === chart.authorId);
  // The version being edited, so a colleague's change is never overwritten silently
  const [base, setBase] = useState(chart);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isEditing) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditing, onClose]);

  const startEditing = () => {
    setBase(chart);
    setDraft({
      ...chart.data,
      symptoms: [...chart.data.symptoms],
      prescriptions: chart.data.prescriptions.map((rx) => ({ ...rx }))
    });
    setIsEditing(true);
  };

  const handleSave = async () => {
    const data = cleanChartForm(draft);
    const errors = formErrors(data);
    if (errors.length) {
      toast.error('Please fix before saving', { description: errors.join('. ') });
      return;
    }
    setSaving(true);
    const saved = await onSave({ ...base, data });
    setSaving(false);
    if (!saved) return;
    setIsEditing(false);
    toast.success('Chart updated');
  };

  const updatePrescription = (
  idx: number,
  key: keyof Prescription,
  value: string) =>
  setDraft((d) => ({
    ...d,
    prescriptions: d.prescriptions.map((rx, i) =>
    i === idx ? { ...rx, [key]: value } : rx
    )
  }));

  // One chart value: plain text (or "-") when viewing, an input when editing
  const field = (key: TextFieldKey, { input = 'text', options }: FieldOptions = {}) => {
    const value = data[key];
    if (!isEditing) {
      if (!value.trim()) return '-';
      return input === 'date' ? formatDateOnly(value) : value;
    }
    const onChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));
    if (options)
    return (
      <select value={value} onChange={onChange} className={inputClass}>
          {options.map((o) =>
        <option key={o} value={o}>{o || 'Not recorded'}</option>
        )}
        </select>);

    if (input === 'textarea')
    return (
      <textarea
        value={value}
        onChange={onChange}
        className={`${inputClass} min-h-[60px]`} />);


    return (
      <input type={input} value={value} onChange={onChange} className={inputClass} />);

  };

  // Portal to <body> so the page layout (e.g. space-y margins) cannot offset the overlay
  return createPortal(
    <div
      className="print-root fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/60 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isEditing) onClose();
      }}>

      <motion.div
        initial={{
          opacity: 0,
          scale: 0.95
        }}
        animate={{
          opacity: 1,
          scale: 1
        }}
        exit={{
          opacity: 0,
          scale: 0.95
        }}
        className="print-sheet bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">

        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isEditing ? 'Edit Chart' : 'Chart Details'}
            </h2>
            <p className="text-sm text-slate-500">
              Created: {new Date(chart.createdAt).toLocaleString()}
              {chart.lastModified !== chart.createdAt &&
              <> · Last modified: {new Date(chart.lastModified).toLocaleString()}</>
              }
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center justify-end gap-2">
            {isEditing ?
            <>
                <button
                onClick={() => setIsEditing(false)}
                className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors">

                  Cancel
                </button>
                <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center gap-2">

                  <SaveIcon className="h-4 w-4" />
                  Save
                </button>
              </> :

            <>
            <button
              onClick={() => window.print()}
              className="btn btn-secondary">

                <PrinterIcon className="h-4 w-4" />
                Print
              </button>
            <button
              onClick={startEditing}
              className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors flex items-center gap-2">

                <PencilIcon className="h-4 w-4" />
                Edit
              </button>
            </>
            }
            <button
              onClick={onClose}
              title="Close"
              className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors ml-2">

              <XIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="print-body p-4 sm:p-6 overflow-y-auto flex-1 space-y-6">
          <Section number={1} title="Patient Information">
            <Row label="Name">{show(patient.name)}</Row>
            <Row label="Patient ID">{show(patient.id)}</Row>
            <Row label="Age / DOB">
              {ageFromDob(patient.dob)} / {formatDateOnly(patient.dob)}
            </Row>
            <Row label="Gender">{show(patient.gender)}</Row>
            <Row label="Blood Type">{show(patient.bloodType)}</Row>
            <Row label="Department">{show(patient.department)}</Row>
          </Section>

          <Section number={2} title="Visit Information">
            <Row label="Visit Date">{field('visitDate', { input: 'date' })}</Row>
            <Row label="Doctor Name">{show(chart.doctorName)}</Row>
            <Row label="Department / Specialization">
              {doctor ? `${doctor.department} / ${doctor.specialty}` : '-'}
            </Row>
            <Row label="Reason for Visit">{field('reasonForVisit')}</Row>
            <Row label="Appointment Type">
              {field('appointmentType', { options: ['New', 'Follow-up'] })}
            </Row>
          </Section>

          <Section number={3} title="Vital Signs">
            <Row label="Height (cm)">{field('height', { input: 'number' })}</Row>
            <Row label="Weight (kg)">{field('weight', { input: 'number' })}</Row>
            <Row label="Blood Pressure (Sys/Dia)">{field('bloodPressure')}</Row>
            <Row label="Pulse Rate (bpm)">
              {field('pulseRate', { input: 'number' })}
            </Row>
            <Row label="Respiratory Rate">
              {field('respiratoryRate', { input: 'number' })}
            </Row>
            <Row label="Body Temperature (°C)">
              {field('temperature', { input: 'number' })}
            </Row>
            <Row label="Oxygen Saturation (SpO2 %)">
              {field('oxygenSaturation', { input: 'number' })}
            </Row>
            <Row label="Body Mass Index (BMI)">
              {show(calcBmi(data.height, data.weight))}
            </Row>
          </Section>

          <Section number={4} title="Symptoms">
            {isEditing ?
            <Row label="Symptoms (one per line)">
                <textarea
                value={draft.symptoms.join('\n')}
                onChange={(e) =>
                setDraft((d) => ({ ...d, symptoms: e.target.value.split('\n') }))
                }
                className={`${inputClass} min-h-[80px]`} />

              </Row> :
            data.symptoms.length > 0 ?
            data.symptoms.map((symptom, idx) =>
            <Row key={idx} label={`Symptom ${idx + 1}`}>
                  {show(symptom)}
                </Row>
            ) :

            <Row label="Symptoms">-</Row>
            }
            <Row label="Duration of Symptoms">{field('durationOfSymptoms')}</Row>
            <Row label="Severity Level">
              {field('severityLevel', { options: ['', 'Mild', 'Moderate', 'Severe'] })}
            </Row>
            <Row label="Additional Notes">
              {field('additionalSymptomNotes', { input: 'textarea' })}
            </Row>
          </Section>

          <Section number={5} title="Medical History">
            <Row label="Past Illness">{field('pastIllness', { input: 'textarea' })}</Row>
            <Row label="Previous Surgeries">
              {field('previousSurgeries', { input: 'textarea' })}
            </Row>
            <Row label="Allergies">{field('allergies', { input: 'textarea' })}</Row>
            <Row label="Family Medical History">
              {field('familyMedicalHistory', { input: 'textarea' })}
            </Row>
            <Row label="Current Medications">
              {field('currentMedications', { input: 'textarea' })}
            </Row>
          </Section>

          <Section number={6} title="Laboratory Results">
            <Row label="Hemoglobin Level">{field('hemoglobin')}</Row>
            <Row label="Vitamin D Level">{field('vitaminD')}</Row>
            <Row label="Blood Sugar (Fasting/Random)">{field('bloodSugar')}</Row>
            <Row label="Cholesterol Level">{field('cholesterol')}</Row>
            <Row label="Platelet Count">{field('plateletCount')}</Row>
            <Row label="Thyroid (TSH)">{field('thyroid')}</Row>
          </Section>

          <Section number={7} title="Diagnosis">
            <Row label="Primary Diagnosis">{field('primaryDiagnosis')}</Row>
            <Row label="Secondary Diagnosis">{field('secondaryDiagnosis')}</Row>
            <Row label="Clinical Assessment">
              {field('clinicalAssessment', { input: 'textarea' })}
            </Row>
          </Section>

          <Section number={8} title="Prescription">
            {data.prescriptions.length === 0 && !isEditing &&
            <Row label="Medicines">-</Row>
            }
            {data.prescriptions.map((rx, idx) =>
            <div key={idx} className="border-b border-slate-200 last:border-b-0">
                <div className="px-5 py-2 bg-slate-50 flex justify-between items-center border-b border-slate-100">
                  <span className="text-xs font-semibold text-slate-500 uppercase">
                    Medication {idx + 1}
                  </span>
                  {isEditing &&
                <button
                  onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    prescriptions: d.prescriptions.filter((_, i) => i !== idx)
                  }))
                  }
                  title="Remove medicine"
                  className="text-slate-400 hover:text-red-500 transition-colors">

                      <XIcon className="h-4 w-4" />
                    </button>
                }
                </div>
                {PRESCRIPTION_FIELDS.map(([key, label]) =>
              <Row key={key} label={label}>
                    {isEditing ?
                <input
                  type="text"
                  value={rx[key]}
                  onChange={(e) => updatePrescription(idx, key, e.target.value)}
                  className={inputClass} /> :


                show(rx[key])
                }
                  </Row>
              )}
              </div>
            )}
            {isEditing &&
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
                <button
                onClick={() =>
                setDraft((d) => ({
                  ...d,
                  prescriptions: [...d.prescriptions, emptyPrescription()]
                }))
                }
                className="text-sm font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1.5">

                  <PlusIcon className="h-4 w-4" /> Add Medicine
                </button>
              </div>
            }
          </Section>

          <Section number={9} title="Clinical Notes">
            <Row label="Doctor Observations">
              {field('doctorObservations', { input: 'textarea' })}
            </Row>
            <Row label="Patient Condition Notes">
              {field('patientConditionNotes', { input: 'textarea' })}
            </Row>
            <Row label="Additional Clinical Comments">
              {field('additionalComments', { input: 'textarea' })}
            </Row>
          </Section>

          <Section number={10} title="Follow-Up">
            <Row label="Next Visit Date">
              {field('nextVisitDate', { input: 'date' })}
            </Row>
            <Row label="Follow-Up Instructions">
              {field('followUpInstructions', { input: 'textarea' })}
            </Row>
            <Row label="Lifestyle / Dietary Advice">
              {field('lifestyleAdvice', { input: 'textarea' })}
            </Row>
          </Section>

          {!isEditing && chart.version > 1 && <ChartHistory chart={chart} />}
          {chart.transcript && !isEditing &&
          <details className="no-print rounded-xl border border-slate-200 p-4">
              <summary className="cursor-pointer text-sm font-semibold text-slate-900">Transcript</summary>
              <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{chart.transcript}</p>
            </details>
          }
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
