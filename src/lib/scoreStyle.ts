import { AUTO_FILL_SCORE } from './extractFields';

export function scoreStyle(score: number) {
  if (score >= 95) return 'bg-emerald-100 text-emerald-700';
  if (score >= AUTO_FILL_SCORE) return 'bg-blue-100 text-blue-700';
  return 'bg-amber-100 text-amber-700';
}
