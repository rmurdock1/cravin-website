'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

const KEY = 'catering-board-collapsed';

function readCollapsed(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/**
 * One stage on the board. It can be folded away; the choice is remembered on
 * this device, so the board stays the way you left it when you come back from
 * a lead. Jumping to #stage-x (the count chips) opens it.
 */
export function StageSection({
  stage,
  label,
  count,
  defaultOpen,
  children,
}: {
  stage: string;
  label: string;
  count: number;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const saved = readCollapsed()[stage];
    if (saved !== undefined) setOpen(!saved);
    const onHash = () => {
      if (window.location.hash === `#stage-${stage}`) {
        setOpen(true);
        requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start' }));
      }
    };
    onHash();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [stage]);

  return (
    <details
      ref={ref}
      id={`stage-${stage}`}
      className="admin-staff-group catering-stage-group"
      open={open}
      onToggle={(e) => {
        const next = (e.currentTarget as HTMLDetailsElement).open;
        if (next === open) return;
        setOpen(next);
        const all = readCollapsed();
        all[stage] = !next;
        try {
          localStorage.setItem(KEY, JSON.stringify(all));
        } catch {
          // Private browsing: the fold just won't be remembered.
        }
      }}
    >
      <summary className="admin-group-heading catering-stage-summary">
        <span className="catering-stage-chevron" aria-hidden="true" />
        {label} <span className="admin-group-count">{count}</span>
      </summary>
      <div className="admin-list">{children}</div>
    </details>
  );
}
