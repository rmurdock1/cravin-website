'use client';

import { useState, useTransition, type FormEvent } from 'react';
import {
  addNote,
  changeStage,
  createManualLead,
  deleteCustomer,
  logCall,
  markContacted,
  saveCustomer,
  saveDeal,
  saveDetails,
  type ActionState,
} from './actions';
import { EVENT_TYPES, LOST_REASONS, MANUAL_SOURCES, PAYMENT_STATUSES, STAGES, type Stage } from '@/lib/catering';
import { locations } from '@/lib/site-data';

/** Submit a form to a server action without React's form-action reset, so a
 *  failed save never wipes what someone typed (same approach as Job Postings).
 *  `after` runs with the result, e.g. to close a panel or clear the box. */
export function useSubmit(
  fn: (prev: ActionState, fd: FormData) => Promise<ActionState>,
  after?: (res: ActionState, form: HTMLFormElement) => void
) {
  const [state, setState] = useState<ActionState>(null);
  const [pending, startTransition] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(async () => {
      const res = await fn(null, fd);
      setState(res);
      after?.(res, form);
    });
  };
  return [state, onSubmit, pending] as const;
}

const centsToInput = (c: number | null) => (c === null ? '' : (c / 100).toFixed(c % 100 ? 2 : 0));

export function Status({ state }: { state: ActionState }) {
  if (!state?.message) return null;
  return (
    <p className={state.ok ? 'admin-template-msg' : 'admin-error'} role="status">
      {state.message}
    </p>
  );
}

/** One-tap actions at the top of a lead. */
export function QuickActions({ id, stage }: { id: string; stage: Stage }) {
  const [pending, startTransition] = useTransition();
  const [callOpen, setCallOpen] = useState(false);
  const [msg, setMsg] = useState<ActionState>(null);
  const [callState, onCall, callPending] = useSubmit(logCall, (res) => {
    if (res?.ok) setCallOpen(false);
  });

  return (
    <div className="catering-quick">
      <div className="catering-quick-row">
        {stage === 'new' && (
          <button
            type="button"
            className="btn btn-warm"
            disabled={pending}
            onClick={() => startTransition(async () => setMsg(await markContacted(id)))}
          >
            {pending ? 'Saving…' : 'Mark contacted'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-outline"
          aria-expanded={callOpen}
          onClick={() => setCallOpen((o) => !o)}
        >
          Log a call
        </button>
      </div>
      {callOpen && (
        <form onSubmit={onCall} className="catering-inline-form">
          <input type="hidden" name="id" value={id} />
          <label>
            What happened? (optional)
            <textarea name="note" rows={2} placeholder="Left a voicemail, sending a quote tomorrow…" />
          </label>
          <button type="submit" className="btn btn-warm" disabled={callPending}>
            {callPending ? 'Saving…' : 'Save call'}
          </button>
        </form>
      )}
      <Status state={callState} />
      <Status state={msg} />
    </div>
  );
}

/** Stage buttons. Quoted, Confirmed and Lost open a short form for what they need. */
export function StageButtons({
  id,
  stage,
  quotedCents,
  finalCents = null,
  estimateCents = null,
}: {
  id: string;
  stage: Stage;
  quotedCents: number | null;
  finalCents?: number | null;
  /** The quote, or the website cart total when there is no quote. */
  estimateCents?: number | null;
}) {
  const [target, setTarget] = useState<Stage | null>(null);
  const [state, onSubmit, pending] = useSubmit(changeStage, (res) => {
    if (res?.ok) setTarget(null);
  });
  const needsForm = (s: Stage) => s === 'quoted' || s === 'confirmed' || s === 'completed' || s === 'lost';

  return (
    <div className="catering-stages">
      <div className="catering-stage-buttons" role="group" aria-label="Stage">
        {STAGES.map((s) => (
          <form key={s.value} onSubmit={onSubmit}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="stage" value={s.value} />
            <button
              type={needsForm(s.value) ? 'button' : 'submit'}
              className={`catering-stage-btn stage-${s.value}${stage === s.value ? ' current' : ''}`}
              aria-pressed={stage === s.value}
              disabled={pending}
              onClick={needsForm(s.value) ? () => setTarget(target === s.value ? null : s.value) : undefined}
            >
              {s.label}
            </button>
          </form>
        ))}
      </div>

      {target && (
        <form onSubmit={onSubmit} className="catering-inline-form">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="stage" value={target} />
          {target === 'quoted' && (
            <label>
              Quote amount ($) *
              <input name="quoted" inputMode="decimal" required defaultValue={centsToInput(quotedCents)} />
            </label>
          )}
          {target === 'confirmed' && (
            <label>
              Final amount ($)
              <input name="final" inputMode="decimal" placeholder={quotedCents !== null ? `Defaults to the quote` : 'Optional'} />
            </label>
          )}
          {target === 'completed' && (
            <label>
              Actual amount charged ($)
              <input
                name="final"
                inputMode="decimal"
                defaultValue={centsToInput(finalCents ?? estimateCents)}
                placeholder="What the customer paid"
              />
              <span className="admin-hint">Used for the booked and actual totals on the board.</span>
            </label>
          )}
          {target === 'lost' && (
            <>
              <label>
                Why was it lost? *
                <select name="lost_reason" required defaultValue="">
                  <option value="" disabled>
                    Choose a reason
                  </option>
                  {LOST_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Details (optional)
                <input name="lost_detail" maxLength={500} />
              </label>
            </>
          )}
          <div className="catering-inline-actions">
            <button type="submit" className="btn btn-warm" disabled={pending}>
              {pending ? 'Saving…' : `Move to ${STAGES.find((s) => s.value === target)?.label}`}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setTarget(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <Status state={state} />
    </div>
  );
}

export function DealForm({
  id,
  quotedCents,
  finalCents,
  paymentStatus,
  assignedTo,
  staff,
}: {
  id: string;
  quotedCents: number | null;
  finalCents: number | null;
  paymentStatus: string;
  assignedTo: string | null;
  staff: { id: string; name: string }[];
}) {
  const [state, onSubmit, pending] = useSubmit(saveDeal);
  return (
    <form onSubmit={onSubmit} className="admin-form catering-form">
      <input type="hidden" name="id" value={id} />
      <div className="admin-form-row">
        <label>
          Quote ($)
          <input name="quoted" inputMode="decimal" defaultValue={centsToInput(quotedCents)} />
        </label>
        <label>
          Final amount ($)
          <input name="final" inputMode="decimal" defaultValue={centsToInput(finalCents)} />
        </label>
      </div>
      <div className="admin-form-row">
        <label>
          Payment
          <select name="payment_status" defaultValue={paymentStatus}>
            {PAYMENT_STATUSES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assigned to
          <select name="assigned_to" defaultValue={assignedTo ?? ''}>
            <option value="">Nobody yet</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="admin-form-actions">
        <Status state={state} />
        <button type="submit" className="btn btn-warm" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

export function DetailsForm({
  id,
  lead,
}: {
  id: string;
  lead: {
    location: string | null;
    event_date: string | null;
    event_time: string | null;
    guest_count: number | null;
    event_type: string | null;
    utensils_needed: boolean | null;
  };
}) {
  const [state, onSubmit, pending] = useSubmit(saveDetails);
  return (
    <form onSubmit={onSubmit} className="admin-form catering-form">
      <input type="hidden" name="id" value={id} />
      <div className="admin-form-row">
        <label>
          Location
          <select name="location" defaultValue={lead.location ?? ''}>
            <option value="">No location chosen</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.shortName}
              </option>
            ))}
          </select>
        </label>
        <label>
          Event type
          <select name="event_type" defaultValue={lead.event_type ?? ''}>
            <option value="">Not given</option>
            {EVENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="admin-form-row">
        <label>
          Event date
          <input type="date" name="event_date" defaultValue={lead.event_date ?? ''} />
        </label>
        <label>
          Time
          <input name="event_time" maxLength={40} placeholder="e.g. 12:30 pickup" defaultValue={lead.event_time ?? ''} />
        </label>
      </div>
      <div className="admin-form-row">
        <label>
          Guests
          <input type="number" name="guest_count" min={1} defaultValue={lead.guest_count ?? ''} />
        </label>
        <label>
          Plates and utensils
          <select
            name="utensils_needed"
            defaultValue={lead.utensils_needed === null ? '' : lead.utensils_needed ? 'yes' : 'no'}
          >
            <option value="">Not given</option>
            <option value="yes">Yes, include</option>
            <option value="no">No</option>
          </select>
        </label>
      </div>
      <div className="admin-form-actions">
        <Status state={state} />
        <button type="submit" className="btn btn-warm" disabled={pending}>
          {pending ? 'Saving…' : 'Save details'}
        </button>
      </div>
    </form>
  );
}

export function NoteForm({ id }: { id: string }) {
  const [state, onSubmit, pending] = useSubmit(addNote, (res, form) => {
    if (res?.ok) form.reset(); // clear the box after saving
  });
  return (
    <form onSubmit={onSubmit} className="admin-form catering-form">
      <input type="hidden" name="id" value={id} />
      <label>
        Add a note
        <textarea name="body" rows={3} required placeholder="Only staff can see notes." />
      </label>
      <div className="admin-form-actions">
        <Status state={state} />
        <button type="submit" className="btn btn-warm" disabled={pending}>
          {pending ? 'Saving…' : 'Add note'}
        </button>
      </div>
    </form>
  );
}

export function CustomerForm({
  customer,
}: {
  customer: { id: string; full_name: string; email: string | null; phone: string | null; company: string | null; notes: string | null };
}) {
  const [state, onSubmit, pending] = useSubmit(saveCustomer);
  return (
    <form onSubmit={onSubmit} className="admin-form catering-form">
      <input type="hidden" name="id" value={customer.id} />
      <div className="admin-form-row">
        <label>
          Name *
          <input name="full_name" required defaultValue={customer.full_name} />
        </label>
        <label>
          Company or organization
          <input name="company" defaultValue={customer.company ?? ''} />
        </label>
      </div>
      <div className="admin-form-row">
        <label>
          Email
          <input type="email" name="email" defaultValue={customer.email ?? ''} />
        </label>
        <label>
          Phone
          <input type="tel" name="phone" defaultValue={customer.phone ?? ''} />
        </label>
      </div>
      <label>
        Staff notes
        <textarea name="notes" rows={3} defaultValue={customer.notes ?? ''} />
      </label>
      <div className="admin-form-actions">
        <Status state={state} />
        <button type="submit" className="btn btn-warm" disabled={pending}>
          {pending ? 'Saving…' : 'Save customer'}
        </button>
      </div>
    </form>
  );
}

/** Add a lead by hand: phone, walk-in, EZCater or email orders. */
export function NewLeadForm() {
  const [state, onSubmit, pending] = useSubmit(createManualLead);
  const [stage, setStage] = useState<Stage>('contacted');
  return (
    <form onSubmit={onSubmit} className="admin-form catering-form admin-form-wrap">
      <h2 className="catering-subhead">Customer</h2>
      <div className="admin-form-row">
        <label>
          Name *
          <input name="full_name" required maxLength={200} />
        </label>
        <label>
          Company or organization
          <input name="company" maxLength={200} />
        </label>
      </div>
      <div className="admin-form-row">
        <label>
          Phone
          <input type="tel" name="phone" />
        </label>
        <label>
          Email
          <input type="email" name="email" />
        </label>
      </div>
      <p className="admin-form-hint admin-hint">An email or a phone number is required. Returning customers are matched automatically.</p>

      <h2 className="catering-subhead">Request</h2>
      <div className="admin-form-row">
        <label>
          Came in by *
          <select name="source" required defaultValue="phone">
            {MANUAL_SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Location
          <select name="location" defaultValue="">
            <option value="">No location chosen</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.shortName}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="admin-form-row">
        <label>
          Event date
          <input type="date" name="event_date" />
        </label>
        <label>
          Time
          <input name="event_time" maxLength={40} placeholder="e.g. 12:30 pickup" />
        </label>
      </div>
      <div className="admin-form-row">
        <label>
          Guests
          <input type="number" name="guest_count" min={1} />
        </label>
        <label>
          Event type
          <select name="event_type" defaultValue="">
            <option value="">Not given</option>
            {EVENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        What they asked for
        <textarea name="message" rows={4} maxLength={5000} />
      </label>

      <h2 className="catering-subhead">Where it stands</h2>
      <div className="admin-form-row">
        <label>
          Stage *
          <select name="stage" value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
            {STAGES.filter((s) => s.value !== 'spam' && s.value !== 'lost').map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Quote ($){stage === 'quoted' ? ' *' : ''}
          <input name="quoted" inputMode="decimal" required={stage === 'quoted'} />
        </label>
        <label>
          Final amount ($)
          <input name="final" inputMode="decimal" placeholder="Defaults to the quote" />
        </label>
      </div>
      <div className="admin-form-actions">
        <Status state={state} />
        <button type="submit" className="btn btn-warm" disabled={pending}>
          {pending ? 'Saving…' : 'Add lead'}
        </button>
      </div>
    </form>
  );
}

/** Admins only: permanently delete a customer and their requests, after a confirm. */
export function DeleteCustomerButton({ id, name, requests }: { id: string; name: string; requests: number }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(null);
  return (
    <div className="catering-quick-row">
      <button
        type="button"
        className="btn btn-outline catering-danger"
        disabled={pending}
        onClick={() => {
          const what = requests ? ` and their ${requests} catering request${requests === 1 ? '' : 's'}` : '';
          if (!window.confirm(`Permanently delete ${name}${what}? This cannot be undone.`)) return;
          startTransition(async () => setState(await deleteCustomer(id)));
        }}
      >
        {pending ? 'Deleting…' : 'Delete customer'}
      </button>
      <Status state={state} />
    </div>
  );
}
