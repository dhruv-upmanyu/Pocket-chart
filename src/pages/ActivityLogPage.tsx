import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ActivityIcon,
  AlertTriangleIcon,
  CalendarIcon,
  EyeIcon,
  FileTextIcon,
  HistoryIcon,
  ImageIcon,
  MicroscopeIcon,
  ShieldIcon,
  SparklesIcon,
  UserCogIcon,
  VideoIcon,
  type LucideIcon
} from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '../lib/api';
import { useData } from '../lib/store';
import { EmptyState, PageHeader } from '../components/ui';
import { ActivityItem, ActivityType } from '../types';

const TYPES: Record<ActivityType, [string, LucideIcon, string]> = {
  chart_created: ['Chart created', FileTextIcon, 'bg-blue-100 text-blue-600'],
  consultation: ['Video consultation', VideoIcon, 'bg-indigo-100 text-indigo-600'],
  field_updated: ['Chart edited', ActivityIcon, 'bg-emerald-100 text-emerald-600'],
  ai_correction: ['Value reviewed', SparklesIcon, 'bg-purple-100 text-purple-600'],
  lab_uploaded: ['Lab report', MicroscopeIcon, 'bg-amber-100 text-amber-600'],
  imaging_uploaded: ['Imaging', ImageIcon, 'bg-amber-100 text-amber-600'],
  patient_updated: ['Patient record', UserCogIcon, 'bg-slate-100 text-slate-600'],
  appointment: ['Appointment', CalendarIcon, 'bg-indigo-100 text-indigo-600'],
  account: ['Account', UserCogIcon, 'bg-purple-100 text-purple-600'],
  security: ['Sign-in and security', ShieldIcon, 'bg-slate-100 text-slate-600'],
  access: ['Record viewed', EyeIcon, 'bg-slate-100 text-slate-600'],
  safety: ['Safety override', AlertTriangleIcon, 'bg-red-100 text-red-600']
};

export function ActivityLogPage() {
  const { activities, patients } = useData();
  const [type, setType] = useState('all');
  const [older, setOlder] = useState<ActivityItem[]>([]);
  const [more, setMore] = useState(activities.length >= 100);
  const all = [...activities, ...older.filter((o) => !activities.some((a) => a.id === o.id))];
  const loadOlder = async () => {
    const before = all.reduce((min, a) => (a.timestamp < min ? a.timestamp : min), new Date().toISOString());
    try {
      const page = await api.get<{ activities: ActivityItem[] }>(`/api/activity?before=${encodeURIComponent(before)}`);
      setOlder((list) => [...list, ...page.activities]);
      setMore(page.activities.length === 100);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const rows = all
    .filter((a) => type === 'all' || a.type === type)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title="System Activity Logs" subtitle="Who changed or opened what. Entries cannot be edited or deleted.">
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter activity" className="input w-auto">
          <option value="all">All activity</option>
          {Object.entries(TYPES).map(([key, [label]]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </PageHeader>

      <div className="card divide-y divide-slate-100">
        {rows.map((a) => {
          const [, Icon, tone] = TYPES[a.type];
          const who = a.userName ?? 'System';
          const patient = patients.find((p) => p.id === a.patientId);
          return (
            <div key={a.id} className="flex items-start gap-3 p-4" data-activity={a.type}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">{a.description}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {who} · {new Date(a.timestamp).toLocaleString()}
                  {patient && (
                    <>
                      {' · '}
                      <Link to={`/patients/${patient.id}`} className="text-blue-600">
                        {patient.name}
                      </Link>
                    </>
                  )}
                </p>
              </div>
            </div>
          );
        })}
        {!rows.length && <EmptyState icon={HistoryIcon} title="No activity of this type yet" />}
      </div>
      {more && (
        <button onClick={loadOlder} className="btn btn-secondary w-full">
          Load older
        </button>
      )}
    </div>
  );
}
