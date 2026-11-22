import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangleIcon } from 'lucide-react';
import { api } from '../lib/api';

/** Free hosted databases stop on a date. Administrators see it before it costs them their data. */
export function DatabaseNotice() {
  const [expiresAt, setExpiresAt] = useState('');
  useEffect(() => {
    api.get<{ expiresAt?: string }>('/api/system').then(
      (info) => setExpiresAt(info.expiresAt ?? ''),
      () => undefined
    );
  }, []);
  if (!expiresAt) return null;

  const days = Math.max(0, Math.floor((Date.parse(expiresAt) - Date.now()) / 86_400_000));
  const urgent = days <= 7;
  return (
    <div
      data-testid="database-notice"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-4 py-3 text-sm ${
        urgent ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-700'
      }`}>
      <AlertTriangleIcon className="h-4 w-4 shrink-0" />
      <span className="min-w-[12rem] flex-1">
        The free database stops around {new Date(expiresAt).toLocaleDateString()} ({days} days left). Download a backup
        and move to another database before then.
      </span>
      <Link to="/admin?tab=system" className="font-semibold underline">
        Back up now
      </Link>
    </div>
  );
}
