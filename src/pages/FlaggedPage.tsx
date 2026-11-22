import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2Icon, CheckIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../lib/store';
import { computeFlags } from '../lib/clinical';
import { reviewValue } from '../lib/actions';
import { AUTO_FILL_SCORE } from '../lib/extractFields';
import { Avatar, EmptyState, PageHeader, SeverityBadge } from '../components/ui';
import { scoreStyle } from '../lib/scoreStyle';
import type { FlaggedMetric, User } from '../types';

export function FlaggedPage({ user }: { user: User }) {
  const { patients, charts } = useData();
  const items = useMemo(() => computeFlags(patients, charts), [patients, charts]);

  // Written into the chart itself, so the chart and this page always agree
  const review = (patientId: string, metric: FlaggedMetric, value: string, message: string) => {
    const key = metric.chartField;
    if (!key || key === 'symptoms' || key === 'prescriptions') return;
    reviewValue(patientId, user, key, value, metric.label);
    toast.success(message);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Flagged Health Improvements"
        subtitle="Out-of-range and uncertain values, worked out from each patient's current chart."
      />

      {items.map((item) => (
        <section key={item.id} className="card overflow-hidden">
          <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
            <Avatar name={item.patientName} />
            <div>
              <Link to={`/patients/${item.patientId}`} className="block font-semibold text-slate-900 hover:text-blue-600">
                {item.patientName}
              </Link>
              <p className="text-xs text-slate-500">{item.patientId}</p>
            </div>
          </div>

          <div className="space-y-4 p-5">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {item.metrics.map((metric) => {
                const unsure = metric.confidenceScore !== undefined && metric.confidenceScore < AUTO_FILL_SCORE;
                const suggested = metric.suggestedCorrection;
                return (
                  <div key={metric.label} data-flag={metric.chartField} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/patients/${item.patientId}?field=${metric.chartField}`}
                        className="text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-blue-600 hover:underline">
                        {metric.label}
                      </Link>
                      <SeverityBadge severity={metric.severity} />
                    </div>
                    <p className="mt-3 text-xl font-semibold text-slate-900">
                      {metric.currentValue} <span className="text-sm font-normal text-slate-500">{metric.unit}</span>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {metric.targetValue && `Target ${metric.targetValue}`}
                      {metric.confidenceScore !== undefined && (
                        <span className={`rounded px-1.5 py-0.5 font-semibold ${scoreStyle(metric.confidenceScore)}`}>
                          {metric.confidenceScore}% voice
                        </span>
                      )}
                    </p>
                    {unsure && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2.5 text-xs">
                        <span className="text-amber-700">{suggested ? `Suggested: ${suggested}` : 'May be mis-heard'}</span>
                        {suggested && (
                          <button
                            onClick={() => review(item.patientId, metric, suggested, 'Suggestion saved to the chart')}
                            className="flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckIcon className="h-3.5 w-3.5" />
                            Accept
                          </button>
                        )}
                        <button
                          onClick={() => review(item.patientId, metric, metric.currentValue, 'Value confirmed')}
                          className="font-semibold text-slate-700">
                          Keep current
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Suggested next steps</h3>
              <p className="text-sm leading-relaxed text-slate-700">{item.recommendation}</p>
            </div>
          </div>
        </section>
      ))}

      {!items.length && (
        <div className="card">
          <EmptyState icon={CheckCircle2Icon} title="Nothing is flagged" />
        </div>
      )}
      <p className="text-xs text-slate-500">Rule-based reminders for demonstration. Not medical advice.</p>
    </div>
  );
}
