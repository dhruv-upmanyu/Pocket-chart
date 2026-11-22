import { useState } from 'react';
import { toast } from 'sonner';
import { addPatient, changePatient, type PatientInput } from '../lib/actions';
import { todayISO } from '../lib/chartForm';
import { useData } from '../lib/store';
import { Modal } from './ui';
import type { Patient, User } from '../types';

const BLOOD_TYPES = ['Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = ['Female', 'Male', 'Other'];

interface PatientFormProps {
  user: User;
  patient?: Patient; // editing when given
  onClose: () => void;
  onAdded?: (id: string) => void;
}

export function PatientFormModal({ user, patient, onClose, onAdded }: PatientFormProps) {
  const doctors = useData().doctors.filter((d) => d.active);
  const [form, setForm] = useState<PatientInput>(() => ({
    name: patient?.name ?? '',
    dob: patient?.dob ?? '',
    gender: patient?.gender ?? 'Female',
    bloodType: patient?.bloodType ?? 'Unknown',
    phone: patient?.phone ?? '',
    email: patient?.email ?? '',
    emergencyContact: patient?.emergencyContact ?? '',
    assignedDoctorId: patient?.assignedDoctorId ?? ''
  }));
  const [version] = useState(patient?.version); // as it was when editing began
  const [busy, setBusy] = useState(false);

  const bind = (key: keyof PatientInput) => ({
    name: `patient-${key}`,
    value: form[key],
    className: 'input mt-1',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const { value } = e.target;
      setForm((f) => ({ ...f, [key]: value }));
    }
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { assignedDoctorId, ...details } = form;
    if (patient) {
      if (await changePatient(patient.id, { ...details, version })) {
        toast.success('Patient details saved');
        onClose();
        return;
      }
    } else {
      const id = await addPatient({ ...details, assignedDoctorId });
      if (id) {
        toast.success(`${form.name} registered as ${id}`);
        onClose();
        onAdded?.(id);
        return;
      }
    }
    setBusy(false);
  };

  return (
    <Modal title={patient ? 'Edit patient' : 'Register patient'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm text-slate-700">
        <label className="block">
          Full name
          <input required maxLength={100} {...bind('name')} />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            Date of birth
            <input type="date" required max={todayISO()} min="1890-01-01" {...bind('dob')} />
          </label>
          <label className="block">
            Gender
            <select {...bind('gender')}>
              {GENDERS.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className="block">
            Blood type
            <select {...bind('bloodType')}>
              {BLOOD_TYPES.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            Phone
            <input type="tel" maxLength={30} {...bind('phone')} />
          </label>
          <label className="block">
            Email
            <input type="email" {...bind('email')} />
          </label>
        </div>
        <label className="block">
          Emergency contact
          <input maxLength={120} {...bind('emergencyContact')} />
        </label>
        {!patient && user.role === 'Administrator' && (
          <label className="block">
            Assigned doctor
            <select {...bind('assignedDoctorId')}>
              <option value="">Not assigned yet</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button disabled={busy} className="btn btn-primary w-full">
          {patient ? 'Save details' : 'Register'}
        </button>
      </form>
    </Modal>
  );
}
