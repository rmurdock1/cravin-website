'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { EVENT_TYPES, formatDateTime, formatEventDate, labelOf, locationLabel, STAGES } from '@/lib/catering';
import { CHANGE_FIELDS, EMAIL_KINDS, STAGE_PATH, type EmailProposal, type OrderChanges } from '@/lib/catering-email-proposal';
import { locations } from '@/lib/site-data';
import { Status, useSubmit } from '../LeadControls';
import { applyEmail, reviewEmail, type ActionState } from '../actions';

export interface InboxEmail {
  id: string;
  gmail_message_id?: string;
  call_phone?: string | null;
  status: string;
  received_at: string;
  from_name: string | null;
  from_email: string | null;
  forwarded_by: string | null;
  subject: string | null;
  snippet: string | null;
  body_text: string | null;
  skip_reason: string | null;
  error: string | null;
  attempts: number;
  matched_lead_id: string | null;
  match_method: string | null;
  applied_lead_id: string | null;
}

export interface InboxOrder {
  id: string;
  label: string;
  stage: string;
  current: OrderChanges;
}

type Key = keyof OrderChanges;

const show = (key: Key, v: OrderChanges[Key]): string => {
  if (v === null || v === undefined || v === '') return 'not set';
  if (key === 'event_date') return formatEventDate(String(v));
  if (key === 'location') return locationLabel(String(v));
  if (key === 'event_type') return labelOf(EVENT_TYPES, String(v));
  if (key === 'utensils_needed') return v ? 'Yes' : 'No';
  if (key === 'guest_count') return `${v}`;
  return String(v);
};

const inputValue = (key: Key, v: OrderChanges[Key]) =>
  key === 'utensils_needed' ? (v === true ? 'yes' : v === false ? 'no' : '') : v === null ? '' : String(v);

function FieldInput({ k, value }: { k: Key; value: OrderChanges[Key] }) {
  const name = `val_${k}`;
  const dv = inputValue(k, value);
  if (k === 'event_date') return <input type="date" name={name} defaultValue={dv} aria-label="Event date" />;
  if (k === 'guest_count') return <input type="number" min={1} name={name} defaultValue={dv} aria-label="Guests" />;
  if (k === 'location')
    return (
      <select name={name} defaultValue={dv} aria-label="Store">
        {locations.map((l) => (
          <option key={l.id} value={l.id}>
            {l.shortName}
          </option>
        ))}
      </select>
    );
  if (k === 'event_type')
    return (
      <select name={name} defaultValue={dv} aria-label="Event type">
        {EVENT_TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>
    );
  if (k === 'utensils_needed')
    return (
      <select name={name} defaultValue={dv} aria-label="Utensils">
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    );
  return <input name={name} defaultValue={dv} maxLength={40} aria-label="Time" />;
}

const MATCH_TEXT: Record<string, string> = {
  email: 'Matched by email address',
  phone: 'Matched by phone number',
  claude: 'Matched by Claude from the details',
};

export function EmailCard({
  email,
  proposal,
  customer,
  orders,
  nextHref,
  autoNote,
}: {
  email: InboxEmail;
  proposal: EmailProposal | null;
  customer: { id: string; full_name: string; company: string | null } | null;
  orders: InboxOrder[];
  /** The next email waiting for review, shown once this one is done. */
  nextHref: string | null;
  /** What the sweep of older mail already filled in on its own. */
  autoNote: string | null;
}) {
  const [state, onSubmit, pending] = useSubmit(applyEmail);
  const [dismissing, startDismiss] = useTransition();
  const [dismissState, setDismissState] = useState<ActionState>(null);
  const suggested = email.matched_lead_id && orders.some((o) => o.id === email.matched_lead_id) ? email.matched_lead_id : 'new';
  const [target, setTarget] = useState<string>(suggested);
  const current = orders.find((o) => o.id === target)?.current ?? null;
  const orderStage = orders.find((o) => o.id === target)?.stage ?? 'new';
  // An email only moves an order forward (or to Lost); hide a move that would pull it back.
  const stageAt = STAGE_PATH.indexOf(orderStage as (typeof STAGE_PATH)[number]);
  const p = proposal;
  const isCall = Boolean(email.gmail_message_id?.startsWith('quo:'));
  const stageOffer =
    p?.stage && (p.stage === 'lost' ? orderStage !== 'lost' : stageAt >= 0 && STAGE_PATH.indexOf(p.stage) > stageAt) ? p.stage : null;
  const proposed = CHANGE_FIELDS.filter((f) => p && p.changes[f.key] !== null);
  const done = state?.ok || dismissState?.ok;

  if (done) {
    return (
      <section className="admin-applicant-block catering-inbox-card is-done">
        <Status state={state ?? dismissState} />
        <div className="catering-quick-row">
          {nextHref ? (
            <Link href={nextHref} className="btn btn-warm">
              Next email
            </Link>
          ) : (
            <span className="admin-hint">That was the last one to review.</span>
          )}
          <Link href="/admin/catering/inbox" className="btn btn-outline">
            Back to the Inbox
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="admin-applicant-block catering-inbox-card">
      <header>
        {p && <span className="catering-inbox-kind">{labelOf(EMAIL_KINDS, p.kind)}</span>}
        <h1 className="catering-inbox-headline">{p?.summary ?? email.subject ?? '(no subject)'}</h1>
        <p className="admin-hint">
          {isCall ? email.subject : email.from_name || email.from_email} · {formatDateTime(email.received_at)}
          {email.forwarded_by ? ` · forwarded by ${email.forwarded_by}` : ''}
        </p>
        {autoNote && <p className="admin-hint">{autoNote} The rest needs your review.</p>}
      </header>

      <form onSubmit={onSubmit} className="admin-form catering-form">
        <input type="hidden" name="id" value={email.id} />

        <label>
          Apply to
          <select name="target" value={target} onChange={(e) => setTarget(e.target.value)}>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.id === email.matched_lead_id ? 'Suggested: ' : ''}
                {o.label}
              </option>
            ))}
            <option value="new">{customer ? `New order for ${customer.full_name}` : 'New customer and order'}</option>
          </select>
        </label>
        <p className="admin-hint">
          {customer ? (
            <>
              {MATCH_TEXT[email.match_method ?? ''] ?? 'Customer on file'}:{' '}
              <Link href={`/admin/catering/customers/${customer.id}`}>
                {customer.full_name}
                {customer.company ? `, ${customer.company}` : ''}
              </Link>
              .
            </>
          ) : (
            'No customer on file matches this email.'
          )}
          {p?.match_reason && email.matched_lead_id && target === email.matched_lead_id
            ? ` Order picked because: ${p.match_reason}${p.match_confidence ? ` (${p.match_confidence} confidence)` : ''}.`
            : ''}
          {target !== 'new' && (
            <>
              {' '}
              <Link href={`/admin/catering/${target}`}>Open the order</Link>
            </>
          )}
        </p>

        {target === 'new' && !customer && (
          <div className="admin-form-row">
            <label>
              Name
              <input name="cust_full_name" defaultValue={p?.customer.full_name ?? email.from_name ?? ''} required maxLength={200} />
            </label>
            <label>
              Email
              <input name="cust_email" type="email" defaultValue={p?.customer.email ?? (isCall ? '' : email.from_email ?? '')} maxLength={254} />
            </label>
            <label>
              Phone
              <input name="cust_phone" defaultValue={p?.customer.phone ?? email.call_phone ?? ''} maxLength={40} />
            </label>
            <label>
              Company
              <input name="cust_company" defaultValue={p?.customer.company ?? ''} maxLength={200} />
            </label>
          </div>
        )}

        {proposed.length > 0 ? (
          <fieldset className="catering-inbox-changes">
            <legend>{target === 'new' ? 'Details for the new order' : 'Changes to the order'}</legend>
            <p className="admin-hint">
              Ticked details are saved {target === 'new' ? 'on the new order' : 'to the order'} when you click{' '}
              {target === 'new' ? 'Add as new order' : 'Apply'}. Untick anything that is wrong, or fix the value first.
            </p>
            <div className={`catering-inbox-change is-head ${current ? 'has-now' : ''}`} aria-hidden="true">
              <span>Save</span>
              <span>Detail</span>
              <span>From the email</span>
              {current && <span>On the order now</span>}
            </div>
            {proposed.map((f) => {
              const value = p!.changes[f.key];
              const same = current !== null && (current[f.key] ?? null) === value;
              const cb = `use_${f.key}_${email.id}`;
              return (
                <div key={`${target}-${f.key}`} className={`catering-inbox-change ${current ? 'has-now' : ''}`}>
                  <input id={cb} type="checkbox" name={`use_${f.key}`} defaultChecked={!same} className="catering-inbox-tick" />
                  <label htmlFor={cb}>{f.label}</label>
                  <FieldInput k={f.key} value={value} />
                  {current && <span className={same ? 'admin-hint' : 'catering-inbox-now'}>{same ? 'Same' : show(f.key, current[f.key])}</span>}
                </div>
              );
            })}
          </fieldset>
        ) : (
          <p className="admin-hint">This email has no order details to copy.</p>
        )}

        <fieldset className="catering-inbox-changes">
          <legend>Also</legend>
          {stageOffer && (
            <label className="catering-inbox-option">
              <input type="checkbox" name="use_stage" defaultChecked className="catering-inbox-tick" />
              <span>
                {stageOffer === 'lost'
                  ? 'Mark the order Lost (cancelled by email)'
                  : `Move the order to ${labelOf(STAGES, stageOffer)}${
                      stageOffer === 'quoted' && p?.quote_amount != null ? ` with a quote of $${p.quote_amount.toFixed(2)}` : ''
                    }`}
                {p?.stage_reason && <span className="admin-hint"> ({p.stage_reason})</span>}
              </span>
            </label>
          )}
          <label className="catering-inbox-option">
            <input type="checkbox" name="use_note" defaultChecked={Boolean(p?.note)} className="catering-inbox-tick" />
            <span>Add this note to the order</span>
          </label>
          <textarea name="note" rows={2} defaultValue={p?.note ?? ''} maxLength={2000} aria-label="Note" />
          <p className="admin-hint">The order timeline always records the email and its summary, ticked or not.</p>
        </fieldset>

        <div className="catering-quick-row">
          <button type="submit" className="btn btn-warm" disabled={pending || dismissing}>
            {pending ? 'Applying…' : target === 'new' ? 'Add as new order' : 'Apply to this order'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={pending || dismissing}
            onClick={() => startDismiss(async () => setDismissState(await reviewEmail(email.id, 'dismiss')))}
          >
            Dismiss
          </button>
        </div>
        <Status state={state ?? dismissState} />
      </form>
    </section>
  );
}

/** Buttons on the other Inbox views. */
export function EmailRowActions({ id, view }: { id: string; view: string }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(null);
  const run = (action: 'review' | 'retry') => startTransition(async () => setState(await reviewEmail(id, action)));
  if (state?.ok) return <Status state={state} />;
  return (
    <div className="catering-quick-row">
      {view === 'skipped' && (
        <button type="button" className="btn btn-outline" disabled={pending} onClick={() => run('review')}>
          It is about catering
        </button>
      )}
      {view === 'done' && (
        <button type="button" className="btn btn-outline" disabled={pending} onClick={() => run('review')}>
          Move back to review
        </button>
      )}
      {view === 'problems' && (
        <button type="button" className="btn btn-outline" disabled={pending} onClick={() => run('retry')}>
          Read again
        </button>
      )}
      <Status state={state} />
    </div>
  );
}
