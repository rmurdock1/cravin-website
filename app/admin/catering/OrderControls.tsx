'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { addNote, logCall, markContacted, type ActionState } from './actions';
import { Status, useSubmit } from './LeadControls';
import type { Stage } from '@/lib/catering';

type Mode = 'note' | 'call';
const COMPOSE_EVENT = 'catering-compose';
const openComposer = (mode: Mode) => document.dispatchEvent(new CustomEvent<Mode>(COMPOSE_EVENT, { detail: mode }));

/** The buttons in the order page header: reach the customer, record what
 *  happened, and the one next step for this stage. */
export function OrderActions({
  id,
  stage,
  email,
  phone,
}: {
  id: string;
  stage: Stage;
  email: string | null;
  phone: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<ActionState>(null);
  const tel = phone?.replace(/[^\d+]/g, '');
  return (
    <div className="order-actions-wrap">
      <div className="order-actions">
        {email ? (
          <a className="btn btn-outline btn-sm" href={`mailto:${email}`}>
            Email
          </a>
        ) : (
          <span className="btn btn-outline btn-sm is-disabled" title="No email on file" aria-disabled="true">
            Email
          </span>
        )}
        {tel ? (
          <>
            <a className="btn btn-outline btn-sm" href={`tel:${tel}`}>
              Call
            </a>
            <a className="btn btn-outline btn-sm" href={`sms:${tel}`}>
              Text
            </a>
          </>
        ) : (
          <span className="btn btn-outline btn-sm is-disabled" title="No phone on file" aria-disabled="true">
            Call
          </span>
        )}
        <span className="order-actions-sep" aria-hidden="true" />
        <button type="button" className="btn btn-outline btn-sm" onClick={() => openComposer('call')}>
          Log a call
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => openComposer('note')}>
          Add note
        </button>
        {stage === 'new' && (
          <button
            type="button"
            className="btn btn-warm btn-sm"
            disabled={pending}
            onClick={() => startTransition(async () => setMsg(await markContacted(id)))}
          >
            {pending ? 'Saving…' : 'Mark contacted'}
          </button>
        )}
      </div>
      <Status state={msg} />
    </div>
  );
}

/** One box for notes and calls, at the top of Activity. The header buttons open it. */
export function Composer({ id }: { id: string }) {
  const [mode, setMode] = useState<Mode>('note');
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const clear = (res: ActionState, form: HTMLFormElement) => {
    if (res?.ok) form.reset();
  };
  const [noteState, onNote, notePending] = useSubmit(addNote, clear);
  const [callState, onCall, callPending] = useSubmit(logCall, clear);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setMode((e as CustomEvent<Mode>).detail);
      wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Focus after the tab switch has rendered.
      requestAnimationFrame(() => boxRef.current?.focus({ preventScroll: true }));
    };
    document.addEventListener(COMPOSE_EVENT, onOpen);
    return () => document.removeEventListener(COMPOSE_EVENT, onOpen);
  }, []);

  const isCall = mode === 'call';
  const pending = isCall ? callPending : notePending;
  return (
    <div className="order-composer" ref={wrapRef}>
      <div className="order-composer-tabs" role="tablist" aria-label="What to record">
        {(['note', 'call'] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'is-active' : undefined} onClick={() => setMode(m)}>
            {m === 'note' ? 'Note' : 'Call'}
          </button>
        ))}
      </div>
      <form onSubmit={isCall ? onCall : onNote} key={mode}>
        <input type="hidden" name="id" value={id} />
        <textarea
          ref={boxRef}
          name={isCall ? 'note' : 'body'}
          rows={3}
          required={!isCall}
          aria-label={isCall ? 'What happened on the call' : 'Note'}
          placeholder={isCall ? 'What happened? Left a voicemail, sending a quote tomorrow…' : 'Only staff can see notes.'}
        />
        <div className="order-composer-foot">
          <Status state={isCall ? callState : noteState} />
          <button type="submit" className="btn btn-warm btn-sm" disabled={pending}>
            {pending ? 'Saving…' : isCall ? 'Save call' : 'Save note'}
          </button>
        </div>
      </form>
    </div>
  );
}

export type FeedKind = 'note' | 'call' | 'email' | 'change';
export interface FeedItem {
  id: string;
  kind: FeedKind;
  type: string;
  when: string;
  who: string;
  text: string;
  failed: boolean;
}

const FILTERS: { value: FeedKind | 'all' | 'transcript'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'note', label: 'Notes' },
  { value: 'call', label: 'Calls' },
  { value: 'email', label: 'Emails' },
  { value: 'transcript', label: 'Transcripts' },
  { value: 'change', label: 'Changes' },
];

/** Everything that happened on this order, newest first, with filters. */
export function ActivityFeed({ items }: { items: FeedItem[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('all');
  const shown = filter === 'all' ? items : items.filter((i) => i.kind === filter);
  return (
    <>
      <div className="order-feed-filters" role="group" aria-label="Show activity">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} className={filter === f.value ? 'is-active' : undefined} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>
      {filter === 'transcript' ? (
        <p className="order-feed-empty">Call transcripts will show here once the phone system is connected.</p>
      ) : shown.length === 0 ? (
        <p className="order-feed-empty">Nothing here yet.</p>
      ) : (
        <ol className="order-feed">
          {shown.map((e) => (
            <li key={e.id} className={`is-${e.kind}${e.failed ? ' is-failed' : ''}`}>
              <span className="order-feed-dot" aria-hidden="true" />
              <div>
                <p>{e.text}</p>
                <span className="order-feed-meta">
                  {e.type} · {e.when} · {e.who}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
