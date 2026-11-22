import { useState } from 'react';
import { toast } from 'sonner';
import { bookAppointment, changeAppointment } from '../lib/actions';
import { useData } from '../lib/store';
import { dayKey, timeKey } from '../lib/format';
import { Modal } from './ui';
import type { Appointment, AppointmentType } from '../types';

const TYPES: AppointmentType[] = ['Consultation', 'Follow-up', 'Lab Review', 'Procedure'];
const LENGTHS = [10, 15, 20, 30, 45, 60, 90, 120];

interface AppointmentFormProps {
  appointment?: Appointment; // editing when given
  patientId?: string;
  date?: string; // YYYY-MM-DD
  onClose: () => void;
}

export function AppointmentFormModal({ appointment, patientId, date, onClose }: AppointmentFormProps) {
  const { patients } = useData();
  const choices = patients.filter((p) => p.status !== 'Archived' || p.id === appointment?.patientId);

  const [base] = useState(appointment); // as it was when editing began
  const [form, setForm] = useState(() => {
    const start = appointment ? new Date(appointment.startsAt) : new Date();
    if (!appointment) start.setHours(start.getHours() + 1, 0, 0, 0);
    return {
      patientId: appointment?.patientId ?? patientId ?? '',
      day: appointment ? dayKey(start) : date ?? dayKey(start),
      time: !appointment && date && date !== dayKey(new Date()) ? '10:00' : timeKey(start),
      minutes: appointment?.minutes ?? 30,
      type: appointment?.type ?? ('Consultation' as AppointmentType),
      mode: appointment?.mode ?? ('Video' as Appointment['mode']),
      notes: appointment?.notes ?? ''
    };
  });
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const unassigned = !!form.patientId && !patients.find((p) => p.id === form.patientId)?.assignedDoctorId;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { day, time, ...rest } = form;
    const start = new Date(`${day}T${time}`); // local time
    if (Number.isNaN(start.getTime())) return;
    if (!base && start.getTime() < Date.now() - 5 * 60000 && !window.confirm('That time has passed. Book it anyway?')) return;
    setBusy(true);
    const input = { ...rest, startsAt: start.toISOString() };
    if (base ? await changeAppointment(base, input) : await bookAppointment(input)) {
      toast.success(base ? 'Appointment updated' : 'Appointment booked');
      onClose();
      return;
    }
    setBusy(false);
  };

  return (
    <Modal title={appointment ? 'Edit appointment' : 'Book appointment'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm text-slate-700">
        <label className="block">
          Patient
          <select required name="apt-patient" disabled={!!appointment} value={form.patientId} onChange={(e) => set({ patientId: e.target.value })} className="input mt-1">
            <option value="">Choose a patient</option>
            {choices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.id})
              </option>
            ))}
          </select>
        </label>
        {unassigned && <p className="text-xs text-amber-700">This patient has no doctor yet. Assign one first.</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            Date
            <input required type="date" name="apt-date" value={form.day} onChange={(e) => set({ day: e.target.value })} className="input mt-1" />
          </label>
          <label className="block">
            Time
            <input required type="time" name="apt-time" value={form.time} onChange={(e) => set({ time: e.target.value })} className="input mt-1" />
          </label>
          <label className="block">
            Length
            <select name="apt-minutes" value={form.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })} className="input mt-1">
              {[...new Set([...LENGTHS, form.minutes])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            Type
            <select name="apt-type" value={form.type} onChange={(e) => set({ type: e.target.value as AppointmentType })} className="input mt-1">
              {TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="block">
            Mode
            <select name="apt-mode" value={form.mode} onChange={(e) => set({ mode: e.target.value as Appointment['mode'] })} className="input mt-1">
              <option>Video</option>
              <option>In person</option>
            </select>
          </label>
        </div>
        <label className="block">
          Notes
          <textarea name="apt-notes" maxLength={1000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} className="input mt-1" />
        </label>
        <button disabled={busy || unassigned} className="btn btn-primary w-full">
          {appointment ? 'Save appointment' : 'Book'}
        </button>
      </form>
    </Modal>
  );
}
