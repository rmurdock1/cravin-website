'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { EVENT_TYPES, formatDateTime, formatEventDate, labelOf, locationLabel } from '@/lib/catering';
import { CHANGE_FIELDS, EMAIL_KINDS, type EmailProposal, type OrderChanges } from '@/lib/catering-email-proposal';
import { locations } from '@/lib/site-data';
import { Status, useSubmit } from '../LeadControls';
import { applyEmail, reviewEmail, type ActionState } from '../actions';

export interface InboxEmail {
  id: string;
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
}: {
  email: InboxEmail;
  proposal: EmailProposal | null;
  customer: { id: string; full_name: string; company: string | null } | null;
  orders: InboxOrder[];
}) {
  const [state, onSubmit, pending] = useSubmit(applyEmail);
  const [dismissing, startDismiss] = useTransition();
  const [dismissState, setDismissState] = useState<ActionState>(null);
  const suggested = email.matched_lead_id && orders.some((o) => o.id === email.matched_lead_id) ? email.matched_lead_id : 'new';
  const [target, setTarget] = useState<string>(suggested);
  const current = orders.find((o) => o.id === target)?.current ?? null;
  const p = proposal;
  const proposed = CHANGE_FIELDS.filter((f) => p && p.changes[f.key] !== null);
  const done = state?.ok || dismissState?.ok;

  if (done) {
    return (
      <section className="admin-applicant-block catering-inbox-card is-done">
        <strong>{email.subject || '(no subject)'}</strong>
        <Status state={state ?? dismissState} />
      </section>
    );
  }

  return (
    <section className="admin-applicant-block catering-inbox-card">
      <header>
        <h2>{email.subject || '(no subject)'}</h2>
        <p className="admin-hint">
          From {email.from_name ? `${email.from_name} ` : ''}
          {email.from_email ? `<${email.from_email}>` : ''} · {formatDateTime(email.received_at)}
          {email.forwarded_by ? ` · forwarded by ${email.forwarded_by}` : ''}
        </p>
      </header>

      {p && (
        <p className="catering-inbox-summary">
          <span className="catering-inbox-kind">{labelOf(EMAIL_KINDS, p.kind)}</span> {p.summary}
        </p>
      )}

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
              <input name="cust_email" type="email" defaultValue={p?.customer.email ?? email.from_email ?? ''} maxLength={254} />
            </label>
            <label>
              Phone
              <input name="cust_phone" defaultValue={p?.customer.phone ?? ''} maxLength={40} />
            </label>
            <label>
              Company
              <input name="cust_company" defaultValue={p?.customer.company ?? ''} maxLength={200} />
            </label>
          </div>
        )}

        {proposed.length > 0 ? (
          <fieldset className="catering-inbox-changes">
            <legend>Details from the email</legend>
            {proposed.map((f) => {
              const value = p!.changes[f.key];
              const same = current !== null && (current[f.key] ?? null) === value;
              return (
                <div key={`${target}-${f.key}`} className="catering-inbox-change">
                  <label className="catering-inline-check">
                    <input type="checkbox" name={`use_${f.key}`} defaultChecked={!same} />
                    {f.label}
                  </label>
                  <FieldInput k={f.key} value={value} />
                  {current && <span className="admin-hint">{same ? 'Already set' : `Now: ${show(f.key, current[f.key])}`}</span>}
                </div>
              );
            })}
          </fieldset>
        ) : (
          <p className="admin-hint">No order details in this email.</p>
        )}

        {p?.stage && (
          <label className="catering-inline-check">
            <input type="checkbox" name="use_stage" defaultChecked />
            {p.stage === 'confirmed' ? 'Move the order to Confirmed' : 'Mark the order Lost (cancelled by email)'}
          </label>
        )}

        <label className="catering-inline-check">
          <input type="checkbox" name="use_note" defaultChecked={Boolean(p?.note)} />
          Add a note to the order
        </label>
        <textarea name="note" rows={2} defaultValue={p?.note ?? ''} maxLength={2000} aria-label="Note" />
        <p className="admin-hint">The order timeline always records the email and its summary.</p>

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

      <details className="catering-edit">
        <summary>Show the email</summary>
        <pre className="catering-inbox-body">{email.body_text || email.snippet || '(no text)'}</pre>
      </details>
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
      {view === 'problems' && (
        <button type="button" className="btn btn-outline" disabled={pending} onClick={() => run('retry')}>
          Read again
        </button>
      )}
      <Status state={state} />
    </div>
  );
}
