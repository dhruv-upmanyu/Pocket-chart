import type { ScheduleItem } from '../types';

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

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** 1-7 for Monday-Sunday, as used by the weekly schedule. */
export const weekday = (d = new Date()) => d.getDay() || 7;

/** The weekly schedule as upcoming visits, soonest first. */
export function upcomingVisits(schedule: ScheduleItem[], now = new Date()) {
  const time = now.toTimeString().slice(0, 5);
  return schedule
    .map((item) => {
      let inDays = (item.dayOfWeek - weekday(now) + 7) % 7;
      if (inDays === 0 && item.endTime < time) inDays = 7;
      const date = new Date(now);
      date.setDate(date.getDate() + inDays);
      const when =
        inDays === 0
          ? 'Today'
          : inDays === 1
            ? 'Tomorrow'
            : date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
      return { ...item, inDays, when };
    })
    .sort((a, b) => a.inDays - b.inDays || a.startTime.localeCompare(b.startTime));
}
