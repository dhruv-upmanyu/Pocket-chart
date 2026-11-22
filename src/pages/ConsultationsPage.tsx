import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CaptionsIcon, DoorOpenIcon, FileCheckIcon, SearchIcon, VideoIcon } from 'lucide-react';
import { useData } from '../lib/store';
import { clockTime, upcomingVisits, whenLabel } from '../lib/format';
import { Avatar, EmptyState, PageHeader } from '../components/ui';

const STEPS = [
  [DoorOpenIcon, '1. Invite', 'Share a link. The patient waits until you admit them.'],
  [CaptionsIcon, '2. Talk', 'Live captions of both sides turn into chart fields.'],
  [FileCheckIcon, '3. Review', 'End the call, check the filled chart and save.']
] as const;

export function ConsultationsPage() {
  const { patients, appointments, charts } = useData();
  const [query, setQuery] = useState('');
  const visits = upcomingVisits(appointments);
  const q = query.trim().toLowerCase();
  const rows = patients
    .filter((p) => p.status !== 'Archived' && `${p.name} ${p.id}`.toLowerCase().includes(q))
    .map((patient) => ({
      patient,
      next: visits.find((v) => v.patientId === patient.id),
      past: charts.filter((c) => c.patientId === patient.id && c.consultation).length
    }))
    .sort((a, b) => (a.next ? Date.parse(a.next.startsAt) : 9e15) - (b.next ? Date.parse(b.next.startsAt) : 9e15));

  return (
    <div className="space-y-6">
      <PageHeader title="Video Consultation" subtitle="See patients over video while the chart writes itself." />

      <div className="brand-panel grid gap-4 rounded-2xl p-5 text-white sm:grid-cols-3 sm:p-6">
        {STEPS.map(([Icon, title, text]) => (
          <div key={title} className="flex gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-glass/15">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-semibold">{title}</h2>
              <p className="text-sm text-white/75">{text}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="relative border-b border-slate-200 p-3">
          <SearchIcon className="absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search patient"
            aria-label="Search patient"
            className="input pl-9"
          />
        </div>
        <ul className="divide-y divide-slate-100">
          {rows.map(({ patient, next, past }) => (
            <li key={patient.id} className="flex flex-wrap items-center gap-3 p-4">
              <Avatar name={patient.name} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">{patient.name}</p>
                <p className="text-xs text-slate-500">
                  {next ? `${whenLabel(next.startsAt)}, ${clockTime(next.startsAt)} · ${next.type}` : 'No visit scheduled'}
                  {past > 0 && ` · ${past} video visit${past > 1 ? 's' : ''} saved`}
                </p>
              </div>
              <Link to={`/consultations/${patient.id}`} className="btn btn-primary">
                <VideoIcon className="h-4 w-4" />
                Start visit
              </Link>
            </li>
          ))}
        </ul>
        {!rows.length && <EmptyState icon={VideoIcon} title="No patients found" />}
      </div>
    </div>
  );
}
