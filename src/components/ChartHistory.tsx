import { useEffect, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import type { ChartFormData, SavedChart } from '../types';

interface Revision {
  version: number;
  data: ChartFormData;
  replacedAt: string;
  replacedBy: string;
}

const LABELS: Partial<Record<keyof ChartFormData, string>> = {
  reasonForVisit: 'Reason for visit',
  pulseRate: 'Pulse rate',
  oxygenSaturation: 'SpO2',
  bloodSugar: 'Blood sugar'
};
const labelOf = (key: keyof ChartFormData) =>
  LABELS[key] ?? key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function show(value: ChartFormData[keyof ChartFormData] | undefined) {
  if (!value || !value.length) return '-';
  if (typeof value === 'string') return value;
  return value
    .map((item) => (typeof item === 'string' ? item : Object.values(item).filter(Boolean).join(' ')))
    .join('; ');
}

/** Who changed what: each saved version compared with the one after it. */
export function ChartHistory({ chart }: { chart: SavedChart }) {
  const [open, setOpen] = useState(false);
  const [revisions, setRevisions] = useState<Revision[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    api.get<{ revisions: Revision[] }>(`/api/charts/${chart.id}/revisions`).then(
      (r) => setRevisions(r.revisions),
      (e: unknown) => setError(errorMessage(e))
    );
  }, [open, chart.id, chart.version]);

  return (
    <details className="no-print rounded-xl border border-slate-200 p-4" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">Edit history ({chart.version - 1})</summary>
      <ul className="mt-3 space-y-3 text-sm">
        {revisions?.map((r, i) => {
          const after = i === 0 ? chart.data : revisions[i - 1].data;
          const changed = (Object.keys(after) as (keyof ChartFormData)[]).filter((k) => show(r.data[k]) !== show(after[k]));
          return (
            <li key={r.version}>
              <p className="text-xs text-slate-500">
                {r.replacedBy} · {new Date(r.replacedAt).toLocaleString()}
              </p>
              {changed.map((key) => (
                <p key={key} className="break-words text-slate-700">
                  {labelOf(key)}: <s className="text-slate-500">{show(r.data[key])}</s> → <b>{show(after[key])}</b>
                </p>
              ))}
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </details>
  );
}
