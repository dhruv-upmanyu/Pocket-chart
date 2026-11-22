import { AlertTriangleIcon, CheckCheckIcon, CheckIcon, XIcon } from 'lucide-react';
import { AUTO_FILL_SCORE } from '../lib/extractFields';
import { scoreStyle } from '../lib/scoreStyle';
import { isInForm } from '../lib/autofill';
import type { Scribe } from '../lib/scribe';

/** Everything understood from the transcript: what is in the chart and what needs a decision. */
export function UnderstoodFields({ scribe }: { scribe: Scribe }) {
  const { draft, fields } = scribe;
  const rows = fields
    .filter((f) => draft.rejected[f.key] !== f.formValue)
    .map((field) => ({ field, filled: isInForm(draft.form, field) }))
    .sort((a, b) => Number(a.filled) - Number(b.filled));
  const confident = rows.filter((r) => !r.filled && r.field.confidenceScore >= AUTO_FILL_SCORE).map((r) => r.field);
  const filled = rows.filter((r) => r.filled).length;

  if (!rows.length)
    return (
      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
        Understood fields appear here as you speak or type.
      </p>
    );

  return (
    <div className="space-y-2" data-testid="understood">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Understood · {filled}/{rows.length} in chart
        </h4>
        {confident.length > 0 && (
          <button
            type="button"
            onClick={() => scribe.accept(...confident)}
            className="flex items-center gap-1 text-xs font-medium text-emerald-700">
            <CheckCheckIcon className="h-3.5 w-3.5" />
            Accept all
          </button>
        )}
      </div>

      {rows.map(({ field, filled: done }) => {
        const review = !done && field.confidenceScore < AUTO_FILL_SCORE;
        return (
          <div
            key={field.key}
            data-field={field.key}
            className={`rounded-xl border p-3 ${review ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500">{field.label}</span>
                  <span
                    title="How sure the rules are that they heard this correctly"
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${scoreStyle(field.confidenceScore)}`}>
                    {field.confidenceScore}%
                  </span>
                  {review && <span className="text-[10px] font-semibold uppercase text-amber-700">Review</span>}
                </div>
                <p className="mt-0.5 break-words text-sm font-semibold text-slate-900">{field.value}</p>
              </div>
              {done ? (
                <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700">
                  <CheckIcon className="h-3.5 w-3.5" />
                  Filled
                </span>
              ) : (
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => scribe.accept(field)}
                    title="Accept into chart"
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-emerald-700 hover:bg-emerald-50">
                    <CheckIcon className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scribe.reject(field)}
                    title="Reject"
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600">
                    <XIcon className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
            {field.note && (
              <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-700">
                <AlertTriangleIcon className="mt-0.5 h-3 w-3 shrink-0" />
                {field.note}
              </p>
            )}
            {field.evidence && (
              <p className="mt-1 line-clamp-2 text-[11px] italic text-slate-500" title={field.evidence}>
                Heard: "{field.evidence}"
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
