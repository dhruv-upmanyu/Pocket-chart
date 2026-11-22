import type { Appointment } from '../types';

export function timeAgo(iso: string) {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 43200) return `${Math.floor(minutes / 1440)}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function clock(seconds: number) {
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return seconds >= 3600
    ? `${Math.floor(seconds / 3600)}:${pad((seconds / 60) % 60)}:${pad(seconds % 60)}`
    : `${pad(seconds / 60)}:${pad(seconds % 60)}`;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------- local dates ----------

const pad2 = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD in the viewer's time zone. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** HH:MM in the viewer's time zone, for time inputs. */
export const timeKey = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function addDays(d: Date, days: number) {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

/** The Monday that starts this date's week, at midnight. */
export function weekStart(d = new Date()) {
  const out = addDays(d, 1 - (d.getDay() || 7));
  out.setHours(0, 0, 0, 0);
  return out;
}

export const endsAt = (a: Appointment) => new Date(Date.parse(a.startsAt) + a.minutes * 60000).toISOString();

export function whenLabel(iso: string, now = new Date()) {
  const day = dayKey(new Date(iso));
  if (day === dayKey(now)) return 'Today';
  if (day === dayKey(addDays(now, 1))) return 'Tomorrow';
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Scheduled appointments that have not finished, soonest first. */
export function upcomingVisits(appointments: Appointment[], now = Date.now()) {
  return appointments
    .filter((a) => a.status === 'Scheduled' && Date.parse(endsAt(a)) > now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
