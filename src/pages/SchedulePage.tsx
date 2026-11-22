import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarPlusIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, PencilIcon, VideoIcon, XIcon } from 'lucide-react';
import { toast } from 'sonner';
import { changeAppointment } from '../lib/actions';
import { useData } from '../lib/store';
import { addDays, clockTime, dayKey, endsAt, weekStart } from '../lib/format';
import { AppointmentFormModal } from '../components/AppointmentForm';
import { PageHeader } from '../components/ui';
import type { Appointment } from '../types';

const STATUS_STYLE: Record<Appointment['status'], string> = {
  Scheduled: 'bg-blue-50 text-blue-700',
  Completed: 'bg-emerald-50 text-emerald-700',
  Cancelled: 'bg-slate-100 text-slate-500'
};

export function SchedulePage() {
  const { appointments, patients, doctors, user } = useData();
  const [params, setParams] = useSearchParams();
  const [week, setWeek] = useState(() => {
    const wanted = params.get('date');
    return weekStart(wanted && !Number.isNaN(Date.parse(wanted)) ? new Date(`${wanted}T00:00`) : new Date());
  });
  const [showCancelled, setShowCancelled] = useState(false);
  const [form, setForm] = useState<{ appointment?: Appointment; patientId?: string; date?: string } | undefined>(() =>
    params.has('book') ? { patientId: params.get('book') ?? '', date: params.get('date') ?? undefined } : undefined
  );

  const closeForm = () => {
    setForm(undefined);
    if (params.has('book')) setParams({}, { replace: true });
  };

  const setStatus = async (a: Appointment, status: Appointment['status']) => {
    if (status === 'Cancelled' && !window.confirm('Cancel this appointment?')) return;
    if (await changeAppointment(a, { status })) toast.success(`Appointment ${status.toLowerCase()}`);
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const today = dayKey(new Date());

  return (
    <div className="space-y-5">
      <PageHeader title="Schedule" subtitle="Appointments in your local time.">
        <button onClick={() => setForm({})} className="btn btn-primary">
          <CalendarPlusIcon className="h-4 w-4" />
          Book appointment
        </button>
      </PageHeader>

      <div className="card flex flex-wrap items-center gap-2 p-2">
        <button onClick={() => setWeek(addDays(week, -7))} className="icon-btn" aria-label="Previous week">
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <button onClick={() => setWeek(weekStart())} className="btn btn-secondary">
          This week
        </button>
        <button onClick={() => setWeek(addDays(week, 7))} className="icon-btn" aria-label="Next week">
          <ChevronRightIcon className="h-5 w-5" />
        </button>
        <p className="text-sm font-medium text-slate-900">
          {week.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} to{' '}
          {days[6].toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
        </p>
        <label className="ml-auto flex items-center gap-1.5 px-2 text-xs text-slate-500">
          <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
          Show cancelled
        </label>
      </div>

      <div className="space-y-3">
        {days.map((day) => {
          const key = dayKey(day);
          const list = appointments
            .filter((a) => dayKey(new Date(a.startsAt)) === key && (showCancelled || a.status !== 'Cancelled'))
            .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
          return (
            <section key={key} className={`card overflow-hidden md:flex ${key === today ? 'border-blue-600' : ''}`}>
              <div className={`flex shrink-0 items-center justify-between gap-2 px-4 py-3 md:w-44 md:flex-col md:items-start md:justify-start ${key === today ? 'bg-blue-50' : 'bg-slate-50'}`}>
                <h2 className="text-sm font-semibold text-slate-900">
                  {day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}
                </h2>
                <button onClick={() => setForm({ date: key })} className="text-xs font-medium text-blue-600">
                  + Book
                </button>
              </div>
              <ul className="min-w-0 flex-1 divide-y divide-slate-100">
                {list.map((a) => {
                  const patient = patients.find((p) => p.id === a.patientId);
                  const doctor = doctors.find((d) => d.id === a.doctorId);
                  return (
                    <li key={a.id} data-appointment={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                      <p className="w-36 shrink-0 text-sm font-medium text-slate-900">
                        {clockTime(a.startsAt)} to {clockTime(endsAt(a))}
                      </p>
                      <div className="min-w-[10rem] flex-1">
                        <Link to={`/patients/${a.patientId}`} className="font-medium text-slate-900 hover:text-blue-600">
                          {patient?.name ?? a.patientId}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {a.type} · {a.mode}
                          {user.role === 'Administrator' && ` · ${doctor?.name ?? 'No doctor'}`}
                          {a.notes && ` · ${a.notes}`}
                        </p>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[a.status]}`}>{a.status}</span>
                      {a.status === 'Scheduled' && (
                        <div className="flex">
                          {a.mode === 'Video' && (
                            <Link to={`/consultations/${a.patientId}`} className="icon-btn" aria-label="Start video visit" title="Start video visit">
                              <VideoIcon className="h-4 w-4" />
                            </Link>
                          )}
                          <button onClick={() => setForm({ appointment: a })} className="icon-btn" aria-label="Edit appointment" title="Edit">
                            <PencilIcon className="h-4 w-4" />
                          </button>
                          <button onClick={() => setStatus(a, 'Completed')} className="icon-btn" aria-label="Mark completed" title="Mark completed">
                            <CheckIcon className="h-4 w-4" />
                          </button>
                          <button onClick={() => setStatus(a, 'Cancelled')} className="icon-btn" aria-label="Cancel appointment" title="Cancel">
                            <XIcon className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
                {!list.length && <li className="px-4 py-3 text-sm text-slate-500">No appointments</li>}
              </ul>
            </section>
          );
        })}
      </div>

      {form && <AppointmentFormModal {...form} onClose={closeForm} />}
    </div>
  );
}
