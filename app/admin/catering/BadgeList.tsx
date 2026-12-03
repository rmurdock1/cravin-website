import type { Badge } from '@/lib/catering';

/** How much a flag asks of someone: red is overdue or blocked, amber is time
 *  pressure, info is worth knowing. Stage is never a flag; the page shows it. */
const TONE: Record<Badge['kind'], 'red' | 'amber' | 'info'> = {
  'needs-reply': 'red',
  'closed-day': 'red',
  'event-soon': 'amber',
  'mark-completed': 'info',
};

export function BadgeList({ badges, extra = [] }: { badges: Badge[]; extra?: { key: string; label: string }[] }) {
  return (
    <span className="catering-flags">
      {badges.map((b) => (
        <span key={b.kind} className={`catering-flag is-${TONE[b.kind]}`}>
          {b.label}
        </span>
      ))}
      {extra.map((f) => (
        <span key={f.key} className="catering-flag is-info">
          {f.label}
        </span>
      ))}
    </span>
  );
}
