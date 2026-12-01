import type { Badge } from '@/lib/catering';

export function BadgeList({ badges }: { badges: Badge[] }) {
  return (
    <div className="catering-badges">
      {badges.map((b) => (
        <span key={b.kind} className={`catering-badge ${b.kind}`}>
          {b.label}
        </span>
      ))}
    </div>
  );
}
