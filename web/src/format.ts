export const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function fmtAvailability(slots: Array<{ day: number; from: string; to: string }>): string {
  if (!slots || slots.length === 0) return 'Flexible';
  return slots
    .slice(0, 3)
    .map((s) => `${DAYS[s.day] ?? '?'} ${s.from}–${s.to}`)
    .join(' · ');
}

export function fmtDistance(km?: number): string | null {
  if (km == null) return null;
  if (km < 1) return '<1 km';
  return `${km} km`;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso.includes('T') ? iso : iso + 'T00:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso.includes('T') ? iso : iso + 'T00:00:00');
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const SKILL_LABEL: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  pro: 'Pro',
};