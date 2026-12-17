'use client';

import { useState, useTransition } from 'react';
import { locations } from '@/lib/site-data';
import type { CateringSettings } from '@/lib/catering';
import { Status, useSubmit } from '../LeadControls';
import type { ActionState } from '../actions';
import {
  addClosure,
  checkInboxNow,
  connectQuoCalls,
  disconnectQuoCalls,
  startEmailSweep,
  stopEmailSweep,
  disconnectGoogle,
  removeClosure,
  saveSettings,
  sendSampleEmails,
  syncCalendarNow,
  turnOffEmailIntake,
  turnOnEmailIntake,
} from './actions';

const list = (v: string[] | undefined) => (v ?? []).join(', ');

export function SettingsForm({ settings, mailReady }: { settings: CateringSettings; mailReady: boolean }) {
  const [state, onSubmit, pending] = useSubmit(saveSettings);
  return (
    <form onSubmit={onSubmit} className="admin-form catering-form">
      <label className="catering-switch">
        <input type="checkbox" name="emails_enabled" defaultChecked={settings.emailsEnabled} disabled={!mailReady && !settings.emailsEnabled} />
        <span>
          <strong>Send catering emails</strong>
          <span className="admin-hint">
            Automatic replies to customers, new lead alerts and reminders. While this is off, nothing is emailed.
            {!mailReady && ' Add RESEND_API_KEY in Netlify before turning this on.'}
          </span>
        </span>
      </label>

      <div className="admin-form-row">
        <label>
          Reply within (business hours)
          <input name="response_sla_business_hours" type="number" min={1} max={24} defaultValue={settings.responseSlaBusinessHours} required />
        </label>
        <label>
          Minimum notice (business days)
          <input name="min_lead_business_days" type="number" min={1} max={14} defaultValue={settings.minLeadBusinessDays} required />
        </label>
      </div>
      <label className="catering-switch">
        <input type="checkbox" name="reminders_enabled" defaultChecked={settings.remindersEnabled} />
        <span>
          <strong>Send unanswered-lead reminders</strong>
          <span className="admin-hint">
            Emails staff when a lead is still New after the reply time. Paused while the catering manager is not yet using the
            platform. Leads are still marked Needs reply either way.
          </span>
        </span>
      </label>
      <p className="admin-hint">
        A lead still New after the reply time is marked Needs reply, and (if reminders are on) staff get a reminder (and a second one at twice the time).
        Events sooner than the minimum notice get the short notice reply. Closed days never count.
      </p>

      <h3 className="catering-subhead">Who gets alerts</h3>
      <label>
        New lead alerts (all locations)
        <input name="alert_default" defaultValue={list(settings.alertRecipients.default)} required />
      </label>
      <details className="catering-edit">
        <summary>Send a location&apos;s alerts somewhere else instead</summary>
        {locations.map((l) => (
          <label key={l.id}>
            {l.shortName} only
            <input name={`alert_${l.id}`} defaultValue={list(settings.alertRecipients[l.id])} placeholder="Leave blank to use the list above" />
          </label>
        ))}
      </details>
      <label>
        Also remind (unanswered leads)
        <input name="reminder_recipients" defaultValue={list(settings.reminderRecipients)} placeholder="For example the owner's email" />
      </label>
      <p className="admin-hint">Separate several addresses with commas. Reminders go to the alert list plus these people.</p>

      <h3 className="catering-subhead">How emails to customers look</h3>
      <div className="admin-form-row">
        <label>
          From name
          <input name="reply_from_name" defaultValue={settings.replyFromName} maxLength={80} />
        </label>
        <label>
          Customer replies go to
          <input name="reply_to" type="email" defaultValue={settings.replyTo} required />
        </label>
      </div>

      <h3 className="catering-subhead">Google review links</h3>
      <p className="admin-hint">Used for the thank-you email after an event (coming in Phase 4).</p>
      {locations.map((l) => (
        <label key={l.id}>
          {l.shortName}
          <input name={`review_${l.id}`} type="url" defaultValue={settings.reviewLinks[l.id] ?? ''} placeholder="https://g.page/r/.../review" />
        </label>
      ))}

      <div className="admin-form-actions">
        <Status state={state} />
        <button type="submit" className="btn btn-warm" disabled={pending}>
          {pending ? 'Saving…' : 'Save settings'}
        </button>
      </div>
    </form>
  );
}

export function SampleEmailButton({ email }: { email: string }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(null);
  return (
    <div className="catering-quick-row">
      <button type="button" className="btn btn-outline" disabled={pending} onClick={() => startTransition(async () => setState(await sendSampleEmails()))}>
        {pending ? 'Sending…' : `Email me samples (${email})`}
      </button>
      <Status state={state} />
    </div>
  );
}

export function AddClosureForm() {
  const [state, onSubmit, pending] = useSubmit(addClosure, (res, form) => {
    if (res?.ok) form.reset();
  });
  return (
    <form onSubmit={onSubmit} className="admin-form catering-form">
      <div className="admin-form-row">
        <label>
          Date
          <input type="date" name="date" required />
        </label>
        <label>
          Location
          <select name="location" defaultValue="">
            <option value="">All locations</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.shortName}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Reason (customers see this)
        <input name="reason" maxLength={100} placeholder="For example Christmas Day" />
      </label>
      <div className="admin-form-actions">
        <Status state={state} />
        <button type="submit" className="btn btn-warm" disabled={pending}>
          {pending ? 'Adding…' : 'Add closed day'}
        </button>
      </div>
    </form>
  );
}

/** One-tap add for a suggested holiday (all locations). */
export function AddSuggestionButton({ date, reason }: { date: string; reason: string }) {
  const [state, onSubmit, pending] = useSubmit(addClosure);
  return (
    <form onSubmit={onSubmit}>
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="reason" value={reason} />
      <button type="submit" className="admin-mini" disabled={pending}>
        {pending ? 'Adding…' : 'Add'}
      </button>
      <Status state={state} />
    </form>
  );
}

export function RemoveClosureButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(null);
  return (
    <>
      <button type="button" className="admin-mini" disabled={pending} onClick={() => startTransition(async () => setState(await removeClosure(id)))}>
        {pending ? 'Removing…' : 'Remove'}
      </button>
      <Status state={state} />
    </>
  );
}

/** Connect, sync and disconnect buttons for the catering@ Google account. */
export function GoogleButtons({ connected }: { connected: boolean }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(null);
  return (
    <div className="catering-quick-row">
      {/* A plain link: the connect route sends the browser on to Google. */}
      <a href="/api/google/connect" className={`btn ${connected ? 'btn-outline' : 'btn-warm'}`}>
        {connected ? 'Connect again' : 'Connect the catering Google account'}
      </a>
      {connected && (
        <>
          <button type="button" className="btn btn-outline" disabled={pending} onClick={() => startTransition(async () => setState(await syncCalendarNow()))}>
            {pending ? 'Syncing…' : 'Sync calendar now'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={pending}
            onClick={() => {
              if (!window.confirm('Disconnect the Google account? Orders stop updating the calendar until it is connected again.')) return;
              startTransition(async () => setState(await disconnectGoogle()));
            }}
          >
            Disconnect
          </button>
        </>
      )}
      <Status state={state} />
    </div>
  );
}

export function EmailIntakeButtons({ on, gmailAllowed }: { on: boolean; gmailAllowed: boolean }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(null);
  const run = (fn: () => Promise<ActionState>) => startTransition(async () => setState(await fn()));
  return (
    <div className="catering-quick-row">
      {!gmailAllowed ? (
        <a href="/api/google/connect" className="btn btn-warm">
          Connect again to allow email
        </a>
      ) : on ? (
        <>
          <button type="button" className="btn btn-outline" disabled={pending} onClick={() => run(checkInboxNow)}>
            {pending ? 'Checking…' : 'Check the inbox now'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={pending}
            onClick={() => {
              if (!window.confirm('Turn off email intake? New catering@ mail stops showing up in the Inbox.')) return;
              run(turnOffEmailIntake);
            }}
          >
            Turn off
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-warm" disabled={pending} onClick={() => run(turnOnEmailIntake)}>
          {pending ? 'Turning on…' : 'Turn on email intake'}
        </button>
      )}
      <Status state={state} />
    </div>
  );
}

export function SweepButtons({ running }: { running: boolean }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(null);
  const run = (fn: () => Promise<ActionState>) => startTransition(async () => setState(await fn()));
  return (
    <div className="catering-quick-row">
      {running ? (
        <button
          type="button"
          className="btn btn-outline"
          disabled={pending}
          onClick={() => {
            if (!window.confirm('Stop the sweep? Emails it has not read yet are dropped. What it already filled in stays.')) return;
            run(stopEmailSweep);
          }}
        >
          Stop the sweep
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-warm"
          disabled={pending}
          onClick={() => {
            if (!window.confirm('Read the last 6 months of catering@ mail? Each email costs about 1.6 cents to read.')) return;
            run(startEmailSweep);
          }}
        >
          {pending ? 'Starting…' : 'Read the last 6 months'}
        </button>
      )}
      <Status state={state} />
    </div>
  );
}

export function QuoButtons({ connected }: { connected: boolean }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(null);
  const run = (fn: () => Promise<ActionState>) => startTransition(async () => setState(await fn()));
  return (
    <div className="catering-quick-row">
      {connected ? (
        <button
          type="button"
          className="btn btn-outline"
          disabled={pending}
          onClick={() => {
            if (!window.confirm('Disconnect Quo? Calls stop showing up in the Inbox. Calls themselves are not affected.')) return;
            run(disconnectQuoCalls);
          }}
        >
          {pending ? 'Disconnecting…' : 'Disconnect'}
        </button>
      ) : (
        <button type="button" className="btn btn-warm" disabled={pending} onClick={() => run(connectQuoCalls)}>
          {pending ? 'Connecting…' : 'Connect Quo'}
        </button>
      )}
      <Status state={state} />
    </div>
  );
}
