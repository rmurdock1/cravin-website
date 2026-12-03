'use client';

import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { bulkMarkVerified, bulkMoveStage, markVerified, type ActionState } from './actions';
import { BULK_STAGES, LOST_REASONS, STAGES, labelOf, type Stage } from '@/lib/catering';
import { Status } from './LeadControls';

export const SELECT_FORM_ID = 'catering-select';
const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[form="${SELECT_FORM_ID}"][name="ids"]`));
/** Boxes on rows you can see; rows inside a folded stage don't count. */
const visibleBoxes = () => boxes().filter((b) => b.offsetParent !== null);
const announce = () => document.dispatchEvent(new Event('change'));

function useTicked() {
  const [state, setState] = useState({ ticked: 0, visible: 0 });
  useEffect(() => {
    const update = () => {
      const visible = visibleBoxes();
      setState({ ticked: boxes().filter((b) => b.checked).length, visible: visible.length });
    };
    update();
    document.addEventListener('change', update);
    document.addEventListener('toggle', update, true); // a stage folding open or shut
    return () => {
      document.removeEventListener('change', update);
      document.removeEventListener('toggle', update, true);
    };
  }, []);
  return state;
}

function setAll(checked: boolean) {
  for (const b of boxes()) b.checked = checked && b.offsetParent !== null;
  announce();
}

/**
 * The board's toolbar. Normally it shows the stage tabs and search (children).
 * Once a row is ticked, the same spot shows what you can do with the ticked
 * rows, so nothing floats over the list. Esc clears the selection.
 */
export function BoardToolbar({ children, oldOrders = false }: { children: ReactNode; oldOrders?: boolean }) {
  const { ticked } = useTicked();
  const [stage, setStage] = useState<Stage | ''>('');
  const [state, setState] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();
  // Keep the toolbar as tall as the tabs were, so ticking a row never shifts the list.
  const mainRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    if (!ticked && mainRef.current) setHeight(mainRef.current.offsetHeight);
  }, [ticked]);

  useEffect(() => {
    if (!ticked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAll(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ticked]);

  return (
    <>
      <div className={`catering-toolbar${ticked ? ' is-selecting' : ''}`} style={ticked && height ? { minHeight: height } : undefined}>
        <div className="catering-toolbar-main" ref={mainRef}>
          {children}
        </div>
        <form
          id={SELECT_FORM_ID}
          className="catering-selbar"
          aria-label="Ticked requests"
          hidden={!ticked}
          onSubmit={(e) => {
            e.preventDefault();
            // Ticked row boxes are included through their form attribute.
            const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
            const verify = fd.get('intent') === 'verify';
            startTransition(async () => {
              const res = verify ? await bulkMarkVerified(null, fd) : await bulkMoveStage(null, fd);
              setState(res);
              if (res?.ok) {
                setAll(false);
                setStage('');
              }
            });
          }}
        >
          <strong className="catering-selbar-count">{ticked} selected</strong>
          <label>
            <span>Move to</span>
            <select name="stage" value={stage} onChange={(e) => setStage(e.target.value as Stage | '')}>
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
              <span>Why</span>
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
          <button type="submit" name="intent" value="move" className="btn btn-warm btn-sm" disabled={!stage || pending}>
            {pending ? 'Saving…' : 'Move'}
          </button>
          {oldOrders && (
            <button type="submit" name="intent" value="verify" className="btn btn-outline btn-sm" disabled={pending}>
              Mark verified
            </button>
          )}
          <button type="button" className="catering-selbar-clear" onClick={() => setAll(false)}>
            Clear selection
          </button>
        </form>
      </div>
      <Status state={state} />
    </>
  );
}

/** Header box: ticks every row shown, or clears them. */
export function SelectAllBox() {
  const { ticked, visible } = useTicked();
  const all = visible > 0 && ticked >= visible;
  return (
    <input
      type="checkbox"
      className="catering-row-check"
      aria-label={all ? 'Clear the selection' : 'Select every request shown'}
      checked={all}
      ref={(el) => {
        if (el) el.indeterminate = ticked > 0 && !all;
      }}
      onChange={(e) => setAll(e.target.checked)}
    />
  );
}

/** Button that clears the "not verified" flag on one old order. */
export function VerifyButton({ id, className = 'btn btn-warm btn-sm' }: { id: string; className?: string }) {
  const [state, setState] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();
  if (state?.ok) return <Status state={state} />;
  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={() => startTransition(async () => setState(await markVerified(id)))}>
        {pending ? 'Saving…' : 'Mark as verified'}
      </button>
      <Status state={state} />
    </>
  );
}
