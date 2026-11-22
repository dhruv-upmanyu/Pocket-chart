import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertOctagonIcon, AlertTriangleIcon, InfoIcon, Loader2Icon, WifiOffIcon, XIcon, type LucideIcon } from 'lucide-react';
import type { ChartStatus, FlaggedMetric } from '../types';

const AVATAR_COLOURS = [
  'bg-blue-100 text-blue-700',
  'bg-emerald-100 text-emerald-700',
  'bg-purple-100 text-purple-700',
  'bg-amber-100 text-amber-700',
  'bg-indigo-100 text-indigo-700'
];

export function Avatar({ name, size = 'h-10 w-10 text-sm' }: { name: string; size?: string }) {
  const hash = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  const initials = name
    .replace(/^Dr\.\s*/i, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${size} ${AVATAR_COLOURS[hash % AVATAR_COLOURS.length]}`}>
      {initials}
    </span>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-500">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const STATUS: Record<ChartStatus, string> = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Review Needed': 'bg-amber-50 text-amber-700 border-amber-200',
  Archived: 'bg-slate-100 text-slate-700 border-slate-200'
};

export function StatusBadge({ status }: { status: ChartStatus }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS[status]}`}>
      {status}
    </span>
  );
}

const SEVERITY: Record<FlaggedMetric['severity'], [string, LucideIcon, string]> = {
  critical: ['Critical', AlertOctagonIcon, 'bg-red-100 text-red-700'],
  warning: ['Warning', AlertTriangleIcon, 'bg-amber-100 text-amber-700'],
  moderate: ['Watch', InfoIcon, 'bg-blue-100 text-blue-700']
};

export function SeverityBadge({ severity }: { severity: FlaggedMetric['severity'] }) {
  const [label, Icon, style] = SEVERITY[severity];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${style}`}>
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
        <Icon className="h-6 w-6" />
      </span>
      <p className="font-medium text-slate-900">{title}</p>
      {text && <p className="max-w-sm text-sm text-slate-500">{text}</p>}
    </div>
  );
}

export function Loading({ full }: { full?: boolean }) {
  return (
    <div role="status" className={`flex items-center justify-center gap-2 text-sm text-slate-500 ${full ? 'page-bg min-h-screen' : 'py-24'}`}>
      <Loader2Icon className="h-5 w-5 animate-spin" />
      Loading...
    </div>
  );
}

export function FullScreenError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="page-bg flex min-h-screen items-center justify-center p-4">
      <div className="card max-w-sm p-6 text-center">
        <EmptyState icon={WifiOffIcon} title="Could not load" text={message} />
        <button onClick={onRetry} className="btn btn-primary w-full">
          Try again
        </button>
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/60 p-4 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="card flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="icon-btn" aria-label="Close">
            <XIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}
