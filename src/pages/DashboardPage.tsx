import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRightIcon,
  CalendarIcon,
  CheckCircle2Icon,
  EarIcon,
  FileTextIcon,
  FlagIcon,
  MegaphoneIcon,
  MicIcon,
  UsersIcon,
  VideoIcon
} from 'lucide-react';
import { User, AppointmentType } from '../types';
import { useData } from '../lib/store';
import { computeFlags } from '../lib/clinical';
import { addDays, clockTime, dayKey, endsAt, timeAgo, upcomingVisits, whenLabel } from '../lib/format';
import { Avatar, EmptyState, SeverityBadge } from '../components/ui';
import { DatabaseNotice } from '../components/DatabaseNotice';

// Checked for colour-blind separation on both the light and dark surface; always shown with the type's name
const TYPE_DOT: Record<AppointmentType, string> = {
  Consultation: 'bg-[#2563eb] dark:bg-[#3b82f6]',
  'Follow-up': 'bg-[#059669]',
  'Lab Review': 'bg-[#7c3aed] dark:bg-[#8b5cf6]',
  Procedure: 'bg-[#d97706]'
};

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export function DashboardPage({ user }: { user: User }) {
  const { patients, charts, appointments, activities } = useData();
  const flags = useMemo(() => computeFlags(patients, charts), [patients, charts]);
  const active = patients.filter((p) => p.status !== 'Archived');
  const visits = upcomingVisits(appointments.filter((s) => active.some((p) => p.id === s.patientId)));
  const next = visits[0];
  const today = dayKey(new Date());
  const week = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i));
  const booked = appointments.filter((a) => a.status !== 'Cancelled');
  const nameOf = (id: string) => patients.find((p) => p.id === id)?.name ?? id;

  const stats = [
    { label: 'Total patients', value: patients.length, icon: UsersIcon, tone: 'bg-blue-50 text-blue-600', to: '/patients' },
    { label: 'Charts saved', value: charts.length, icon: FileTextIcon, tone: 'bg-emerald-50 text-emerald-600', to: '/patients' },
    { label: 'Visits today', value: booked.filter((a) => dayKey(new Date(a.startsAt)) === today).length, icon: CalendarIcon, tone: 'bg-purple-50 text-purple-600', to: '/consultations' },
    { label: 'Patients flagged', value: flags.length, icon: FlagIcon, tone: 'bg-amber-50 text-amber-600', to: '/flagged' }
  ];

  return (
    <div className="space-y-5">
      {user.role === 'Administrator' && <DatabaseNotice />}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="brand-panel grid gap-6 rounded-3xl p-6 text-white sm:p-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-center">
        <div>
          <p className="text-sm text-teal-300">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
            {greeting()}, {user.name}
          </h1>
          <p className="mt-2 max-w-lg text-white/75">
            Talk to your patient. MedScribe listens, understands English, Hindi and Hinglish, and fills the chart for you.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to="/consultations" className="btn btn-primary">
              <VideoIcon className="h-4 w-4" />
              Start video consultation
            </Link>
            <Link to={next ? `/patients/${next.patientId}?tab=new_chart` : '/patients'} className="btn bg-glass/15 text-white hover:bg-glass/25">
              <MicIcon className="h-4 w-4" />
              Chart by voice
            </Link>
            <Link to="/voice-test" className="btn bg-glass/15 text-white hover:bg-glass/25">
              <EarIcon className="h-4 w-4" />
              Test understanding
            </Link>
          </div>
        </div>

        {next && (
          <div className="rounded-2xl bg-glass/10 p-4">
            <p className="text-xs uppercase tracking-wider text-white/75">Next visit</p>
            <p className="mt-2 text-lg font-semibold">{nameOf(next.patientId)}</p>
            <p className="text-sm text-white/75">
              {whenLabel(next.startsAt)}, {clockTime(next.startsAt)} to {clockTime(endsAt(next))} · {next.type}
            </p>
            <div className="mt-3 flex gap-4 text-sm font-medium">
              <Link to={`/consultations/${next.patientId}`} className="flex items-center gap-1 text-teal-300">
                Join by video <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <Link to={`/patients/${next.patientId}`} className="text-white/75 hover:text-white">
                Open chart
              </Link>
            </div>
          </div>
        )}
      </motion.section>

      {!patients.length && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-sm text-slate-700">
            <b className="block text-slate-900">No patients yet</b>
            Register your first patient, or ask an administrator to assign one to you.
          </p>
          <Link to="/patients" className="btn btn-primary">
            <UsersIcon className="h-4 w-4" />
            Go to patients
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} to={s.to} className="card p-4 transition-shadow hover:shadow-md sm:p-5">
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${s.tone}`}>
              <s.icon className="h-5 w-5" />
            </span>
            <p className="mt-3 text-3xl font-semibold text-slate-900">{s.value}</p>
            <p className="text-sm text-slate-500">{s.label}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <h2 className="flex items-center justify-between border-b border-slate-200 px-5 py-4 font-semibold text-slate-900">
            Needs attention
            <Link to="/flagged" className="text-sm font-medium text-blue-600">
              View all
            </Link>
          </h2>
          <ul className="divide-y divide-slate-100">
            {flags.slice(0, 5).map((f) => {
              const top = f.metrics[0];
              return (
                <li key={f.id}>
                  <Link
                    to={`/patients/${f.patientId}?field=${top.chartField}`}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                    <Avatar name={f.patientName} size="h-9 w-9 text-xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-900">{f.patientName}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {top.label}: {top.currentValue} {top.unit}
                      </span>
                    </span>
                    <SeverityBadge severity={top.severity} />
                  </Link>
                </li>
              );
            })}
          </ul>
          {!flags.length && <EmptyState icon={CheckCircle2Icon} title="All values look fine" />}
        </section>

        <section className="card overflow-hidden">
          <h2 className="flex items-center justify-between border-b border-slate-200 px-5 py-4 font-semibold text-slate-900">
            Recent updates
            <Link to="/activity" className="text-sm font-medium text-blue-600">
              View all
            </Link>
          </h2>
          <ul className="divide-y divide-slate-100">
            {[...activities]
              .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
              .slice(0, 5)
              .map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-5 py-3">
                  <MegaphoneIcon className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <span className="min-w-0 flex-1 text-sm text-slate-900">{a.description}</span>
                  <span className="whitespace-nowrap text-xs text-slate-500">{timeAgo(a.timestamp)}</span>
                </li>
              ))}
          </ul>
        </section>
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <CalendarIcon className="h-5 w-5 text-blue-600" />
            Next 7 days
          </h2>
          <div className="flex flex-wrap gap-3 text-xs text-slate-500">
            {(Object.keys(TYPE_DOT) as AppointmentType[]).map((type) => (
              <span key={type} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${TYPE_DOT[type]}`} />
                {type}
              </span>
            ))}
          </div>
        </div>
        <div className="grid divide-y divide-slate-200 lg:grid-cols-7 lg:divide-x lg:divide-y-0">
          {week.map((date) => {
            const key = dayKey(date);
            const items = booked
              .filter((s) => dayKey(new Date(s.startsAt)) === key)
              .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
            return (
              <div key={key} className={`min-w-0 p-3 lg:min-h-[10rem] ${key === today ? 'bg-blue-50' : ''}`}>
                <p className={`mb-2 text-sm font-semibold ${key === today ? 'text-blue-600' : 'text-slate-700'}`}>
                  {date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}
                  {key === today && ' · Today'}
                </p>
                {items.map((s) => (
                  <Link
                    key={s.id}
                    to={`/patients/${s.patientId}`}
                    className="mb-2 block rounded-lg border border-slate-200 bg-white p-2 text-xs hover:shadow-md">
                    <span className="block truncate font-semibold text-slate-900">{nameOf(s.patientId)}</span>
                    <span className="block text-slate-500">
                      {clockTime(s.startsAt)} - {clockTime(endsAt(s))}
                    </span>
                    <span className="mt-1 flex items-center gap-1.5 text-slate-700">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${TYPE_DOT[s.type]}`} />
                      <span className="truncate">{s.type}</span>
                    </span>
                  </Link>
                ))}
                {!items.length && <p className="text-xs text-slate-500">Free</p>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
