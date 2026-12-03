'use client';

import { useEffect, useState, useTransition } from 'react';
import { bulkMoveStage, markVerified, type ActionState } from './actions';
import { BULK_STAGES, LOST_REASONS, STAGES, labelOf, type Stage } from '@/lib/catering';
import { Status } from './LeadControls';

export const BULK_FORM_ID = 'catering-bulk';
const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[form="${BULK_FORM_ID}"][name="ids"]`));

/**
 * Bar under the board for moving many requests at once. The tick boxes on each
 * row belong to this form through their `form` attribute, so the rows stay
 * server-rendered links.
 */
export function BulkBar({ shown }: { shown: number }) {
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [stage, setStage] = useState<Stage | ''>('');
  const [state, setState] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const update = () => {
      const all = boxes();
      setTotal(all.length);
      setCount(all.filter((b) => b.checked).length);
    };
    update();
    document.addEventListener('change', update);
    return () => document.removeEventListener('change', update);
  }, [shown]);

  // "Tick all" ticks only rows you can see, never ones inside a folded stage.
  const setAll = (checked: boolean) => {
    for (const b of boxes()) b.checked = checked && b.offsetParent !== null;
    setCount(boxes().filter((b) => b.checked).length);
  };

  return (
    <form
      id={BULK_FORM_ID}
      className={`catering-bulk${count ? ' is-active' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        // Ticked row boxes are included through their form attribute.
        const fd = new FormData(e.currentTarget);
        startTransition(async () => {
          const res = await bulkMoveStage(null, fd);
          setState(res);
          if (res?.ok) {
            setAll(false);
            setStage('');
          }
        });
      }}
    >
      <div className="catering-bulk-row">
        <label className="catering-bulk-all">
          <input
            type="checkbox"
            checked={count > 0 && count === total}
            onChange={(e) => setAll(e.target.checked)}
            aria-label="Tick every request shown"
          />
          {count ? `${count} ticked` : 'Tick all shown'}
        </label>
        <label>
          Move to
          <select name="stage" value={stage} onChange={(e) => setStage(e.target.value as Stage | '')} required>
            <option value="">Choose a stage</option>
            {BULK_STAGES.map((s) => (
              <option key={s} value={s}>
                {labelOf(STAGES, s)}
              </option>
            ))}
          </select>
        </label>
        {stage === 'lost' && (
          <label>
            Why
            <select name="lost_reason" required defaultValue="">
              <option value="">Choose a reason</option>
              {LOST_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" className="btn btn-warm" disabled={!count || !stage || pending}>
          {pending ? 'Moving…' : count ? `Move ${count}` : 'Move'}
        </button>
      </div>
      <Status state={state} />
    </form>
  );
}

/** Lead page banner for an old order nobody has checked yet. */
export function NotVerifiedBanner({ id }: { id: string }) {
  const [state, setState] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();
  if (state?.ok) return <Status state={state} />;
  return (
    <div className="catering-unverified-banner">
      <p>
        <strong>Old order, not verified.</strong> This came from the old form system and its amounts have not been checked
        against an invoice, so it is left out of booked and pipeline totals and never shows as needing a reply. Once
        the stage and amounts are right, mark it verified.
      </p>
      <button
        type="button"
        className="btn btn-outline"
        disabled={pending}
        onClick={() => startTransition(async () => setState(await markVerified(id)))}
      >
        {pending ? 'Saving…' : 'Mark as verified'}
      </button>
      <Status state={state} />
    </div>
  );
}
