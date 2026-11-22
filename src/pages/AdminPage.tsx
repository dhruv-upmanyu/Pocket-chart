import { useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlusIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../lib/store';
import { addPatient, changePatient } from '../lib/actions';
import { todayISO } from '../lib/chartForm';
import { mockDoctors } from '../data/mockData';
import { PageHeader } from '../components/ui';
import type { ChartStatus, User } from '../types';

const BLANK = { name: '', dob: '', gender: 'Female', bloodType: 'O+', assignedDoctorId: mockDoctors[0].id };
const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export function AdminPage({ user }: { user: User }) {
  const { patients } = useData();
  const [form, setForm] = useState(BLANK);
  const set = (key: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { value } = e.target;
    setForm((f) => ({ ...f, [key]: value }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const doctor = mockDoctors.find((d) => d.id === form.assignedDoctorId);
    if (!form.name.trim() || !doctor) return;
    const id = addPatient({ ...form, name: form.name.trim(), department: doctor.department, status: 'Active' }, user);
    toast.success(`${form.name.trim()} registered as ${id}`);
    setForm(BLANK);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="System Administration" subtitle="Register patients, assign doctors and manage record status." />
      <div className="grid gap-5 lg:grid-cols-3">
        <form onSubmit={submit} className="card h-fit space-y-3 p-5 text-sm text-slate-700">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <UserPlusIcon className="h-4 w-4 text-blue-600" />
            Register patient
          </h2>
          <label className="block">
            Full name
            <input required name="patient-name" value={form.name} onChange={set('name')} className="input mt-1" />
          </label>
          <label className="block">
            Date of birth
            <input required name="patient-dob" type="date" max={todayISO()} value={form.dob} onChange={set('dob')} className="input mt-1" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              Gender
              <select value={form.gender} onChange={set('gender')} className="input mt-1">
                {['Female', 'Male', 'Other'].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
            <label className="block">
              Blood type
              <select value={form.bloodType} onChange={set('bloodType')} className="input mt-1">
                {BLOOD_TYPES.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="block">
            Assigned doctor
            <select value={form.assignedDoctorId} onChange={set('assignedDoctorId')} className="input mt-1">
              {mockDoctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary w-full">Register</button>
        </form>

        <div className="card divide-y divide-slate-100 lg:col-span-2">
          {patients.map((p) => (
            <div key={p.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
              <Link to={`/patients/${p.id}`} className="min-w-0 flex-1">
                <span className="block font-medium text-slate-900">{p.name}</span>
                <span className="text-xs text-slate-500">{p.id}</span>
              </Link>
              <select
                value={p.assignedDoctorId}
                aria-label={`Doctor for ${p.name}`}
                onChange={(e) => {
                  const doctor = mockDoctors.find((d) => d.id === e.target.value);
                  if (doctor)
                    changePatient(p.id, { assignedDoctorId: doctor.id, department: doctor.department }, user, `${p.name} assigned to ${doctor.name}`);
                }}
                className="input sm:w-52">
                {mockDoctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={p.status}
                aria-label={`Status of ${p.name}`}
                onChange={(e) => changePatient(p.id, { status: e.target.value as ChartStatus }, user, `${p.name} marked ${e.target.value}`)}
                className="input sm:w-40">
                {['Active', 'Review Needed', 'Archived'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
