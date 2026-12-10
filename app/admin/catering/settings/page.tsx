import { requireOwner } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { formatDayLong, nyParts } from '@/lib/business-days';
import { locationLabel, parseSettings } from '@/lib/catering';
import { upcomingHolidays } from '@/lib/holidays';
import { mailConfigured } from '@/lib/mail';
import { CateringNav } from '../CateringNav';
import { CATERING_GOOGLE_ACCOUNT, GMAIL_SCOPE, getGoogleConnection, googleConfigured } from '@/lib/google';
import { GMAIL_TOPIC, gmailPushUrl, sweepCounts, sweepState } from '@/lib/catering-email-sync';
import { createAdminClient } from '@/lib/supabase/admin';
import { aiConfigured } from '@/lib/catering-email-ai';
import { formatDateTime } from '@/lib/catering';
import { getQuoConnection, quoConfigured } from '@/lib/quo';
import { brand } from '@/lib/site-data';
import {
  AddClosureForm,
  AddSuggestionButton,
  EmailIntakeButtons,
  SweepButtons,
  GoogleButtons,
  QuoButtons,
  RemoveClosureButton,
  SampleEmailButton,
  SettingsForm,
} from './SettingsForms';

export const dynamic = 'force-dynamic';

interface ClosureRow {
  id: string;
  location: string | null;
  date: string;
  reason: string | null;
}

const GOOGLE_RESULTS: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: 'Google account connected. Use Sync calendar now to add the upcoming orders.' },
  denied: { ok: false, text: 'Google access was not allowed, so nothing changed.' },
  expired: { ok: false, text: 'That sign-in took too long or was opened in another browser. Try again.' },
  wrong_domain: { ok: false, text: 'Use a cravinjc.com Google account (catering@cravinjc.com).' },
  no_refresh: { ok: false, text: 'Google did not give lasting access. Try Connect again.' },
  missing_scope: { ok: false, text: 'Calendar access was unticked on the Google screen. Connect again and leave it ticked.' },
  not_configured: { ok: false, text: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set in Netlify yet.' },
  save_failed: { ok: false, text: 'Could not save the connection. Has migration 0014 been applied?' },
  failed: { ok: false, text: 'Connecting to Google failed. Try again.' },
};

export default async function CateringSettingsPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const { supabase, user } = await requireOwner();
  const googleResult = GOOGLE_RESULTS[(await searchParams).google ?? ''];
  const google = await getGoogleConnection();
  const googleReady = googleConfigured();
  const today = nyParts(new Date()).ymd;
  const [{ data: rows }, { data: closureRows }] = await Promise.all([
    supabase.from('catering_settings').select('key, value'),
    supabase.from('business_closures').select('id, location, date, reason').gte('date', today).order('date'),
  ]);
  const settings = parseSettings(rows);
  const admin = createAdminClient();
  const sweep = google?.gmail_enabled ? await sweepState(admin) : null;
  const quo = await getQuoConnection(admin);
  const quoReady = quoConfigured();
  const swept = sweep?.gmail_sweep_status ? await sweepCounts(admin) : null;
  const sweepRunning = sweep?.gmail_sweep_status === 'listing' || sweep?.gmail_sweep_status === 'reading';
  const migrated = (rows ?? []).some((r) => r.key === 'emails_enabled');
  const mailReady = mailConfigured();
  const closures = (closureRows ?? []) as ClosureRow[];
  const allLocationDates = new Set(closures.filter((c) => c.location === null).map((c) => c.date));
  const suggestions = upcomingHolidays(today).filter((h) => !allLocationDates.has(h.date));

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb trail={[{ label: 'Admin', href: '/admin' }, { label: 'Catering', href: '/admin/catering' }, { label: 'Settings' }]} />
      <div className="admin-page-head">
        <div>
          <h1>Catering settings</h1>
          <p className="admin-hint">Emails, alerts and the days the restaurants are closed. Only Admins can change these.</p>
        </div>
      </div>
      <CateringNav active="settings" isOwner />

      {!migrated && (
        <p className="admin-error">Migration 0011 has not been applied yet. Run it in the Supabase SQL editor before saving settings.</p>
      )}

      <section className="admin-applicant-block">
        <h2>Emails</h2>
        <p className={`catering-status ${settings.emailsEnabled ? 'on' : 'off'}`}>
          {settings.emailsEnabled ? 'Catering emails are on.' : 'Catering emails are off. Nothing is being emailed.'}
          {!mailReady && ' The email service is not connected yet (RESEND_API_KEY is missing).'}
        </p>
        {mailReady && user.email && <SampleEmailButton email={user.email} />}
        <SettingsForm settings={settings} mailReady={mailReady} />
      </section>

      <section className="admin-applicant-block" id="google">
        <h2>Google Calendar</h2>
        <p className="admin-hint">
          Every order with an event date goes on the {CATERING_GOOGLE_ACCOUNT} calendar as soon as it is added, with the customer,
          guests, store and a link to the order. Colours show the stage: orange New, yellow Contacted, blue Quoted, green
          Confirmed, grey Completed. Requests not booked yet say so in the title. Events update when the order changes and come
          off if it is lost or spam. Prices are left off.
        </p>
        {googleResult && <p className={googleResult.ok ? 'admin-template-msg' : 'admin-error'}>{googleResult.text}</p>}
        <p className={`catering-status ${google ? 'on' : 'off'}`}>
          {google ? `Connected to ${google.account_email}.` : 'Not connected. Orders are not going on the calendar.'}
          {!googleReady && ' GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set in Netlify yet.'}
        </p>
        {google && google.account_email !== CATERING_GOOGLE_ACCOUNT && (
          <p className="admin-error">This is not {CATERING_GOOGLE_ACCOUNT}, so events go on {google.account_email}&apos;s calendar instead.</p>
        )}
        {google?.last_error && <p className="admin-error">Last problem: {google.last_error}</p>}
        {googleReady && <GoogleButtons connected={Boolean(google)} />}
      </section>

      {google && (
        <section className="admin-applicant-block" id="email-intake">
          <h2>Email intake</h2>
          <p className="admin-hint">
            New mail to {CATERING_GOOGLE_ACCOUNT}, including emails staff forward to it, and replies staff send from it are read by Claude.
            When an email clearly moves an order forward (a reply sent moves New to Contacted, a quote with a total moves it to Quoted, the
            customer booking or paying moves it to Confirmed), the stage changes on its own and the order timeline says why. It never
            moves an order back or marks it Lost. Changes to dates, guests and other details wait in Catering &gt; Inbox until someone
            clicks Apply. Mail that was already in the inbox before intake was turned on is not read; forward it to {CATERING_GOOGLE_ACCOUNT}{' '}
            to add it.
          </p>
          <p className={`catering-status ${google.gmail_enabled ? 'on' : 'off'}`}>
            {google.gmail_enabled ? 'Email intake is on.' : 'Email intake is off.'}
            {google.gmail_enabled &&
              (google.gmail_watch_expires_at
                ? ' New mail shows up within a minute.'
                : ' Instant updates are not set up, so new mail is read every 30 minutes.')}
            {google.gmail_checked_at && ` Last checked ${formatDateTime(google.gmail_checked_at)}.`}
          </p>
          {!google.scopes.includes(GMAIL_SCOPE) && (
            <p className="admin-hint">The Google connection was made before email intake existed. Connect again as {CATERING_GOOGLE_ACCOUNT} and allow Gmail.</p>
          )}
          {!aiConfigured() && <p className="admin-error">ANTHROPIC_API_KEY_CATERING is not set in Netlify, so emails are saved but not read yet.</p>}
          <EmailIntakeButtons on={google.gmail_enabled} gmailAllowed={google.scopes.includes(GMAIL_SCOPE)} />
          {sweep && (
            <div className="catering-sweep">
              <h3 className="catering-subhead">Older mail</h3>
              <p className="admin-hint">
                Reads the last 6 months of {CATERING_GOOGLE_ACCOUNT}, archived mail included, after any new mail. Where an email only adds
                what is missing (a phone number or company, a blank order detail, a past booked order that is not on file), it is filled
                in on its own and listed under Inbox &gt; Done. Anything that would change details already on file goes to Inbox &gt; To
                review.
              </p>
              {swept && (
                <p className={`catering-status ${sweepRunning ? 'on' : 'off'}`}>
                  {sweep.gmail_sweep_status === 'listing'
                    ? `Collecting emails: ${sweep.gmail_sweep_listed} so far.`
                    : sweep.gmail_sweep_status === 'reading'
                      ? `Reading: ${swept.pending + swept.error} of ${sweep.gmail_sweep_listed} left.`
                      : sweep.gmail_sweep_status === 'stopped'
                        ? 'The sweep was stopped.'
                        : 'The sweep is done.'}{' '}
                  {swept.applied} filled in, {swept.proposed} to review, {swept.ignored} not about catering
                  {swept.dismissed ? `, ${swept.dismissed} dismissed` : ''}. Cost so far ${swept.cost.toFixed(2)}.
                  {sweep.gmail_sweep_started_at && ` Started ${formatDateTime(sweep.gmail_sweep_started_at)}.`}
                </p>
              )}
              <SweepButtons running={sweepRunning} />
            </div>
          )}
          <details className="catering-edit">
            <summary>Instant updates (Google Pub/Sub) setup details</summary>
            <p className="admin-hint">
              Topic: <code>{GMAIL_TOPIC}</code>
            </p>
            <p className="admin-hint">
              Push endpoint for the subscription (keep it private; it only lets Google wake the inbox check):
              <br />
              <code style={{ wordBreak: 'break-all' }}>{gmailPushUrl() ?? 'Not available'}</code>
            </p>
            <p className="admin-hint">Steps are in docs/google-cloud-setup.md, part 2. After setting it up, turn intake off and on again.</p>
          </details>
        </section>
      )}

      <section className="admin-applicant-block" id="phone-calls">
        <h2>Phone calls (Quo)</h2>
        <p className="admin-hint">
          Calls on the catering line, {brand.cateringPhoneFormatted}, are read by Claude once Quo has the transcript, usually a minute or
          two after the call. They follow the same rules as email: a clear stage change (for example, a call with a new customer moves the
          order to Contacted) happens on its own, and other changes wait in Catering &gt; Inbox. Calls are matched to customers by phone
          number. Missed calls and calls without a transcript are not read.
        </p>
        <p className={`catering-status ${quo ? 'on' : 'off'}`}>
          {quo ? `Connected since ${formatDateTime(quo.connected_at)}.` : 'Not connected. Calls are not read.'}
          {quo?.last_event_at && ` Last call received ${formatDateTime(quo.last_event_at)}.`}
          {!quoReady && ' QUO_API_KEY is not set in Netlify yet.'}
        </p>
        {quo?.last_error && quo.last_error_at && <p className="admin-error">Last problem ({formatDateTime(quo.last_error_at)}): {quo.last_error}</p>}
        {!aiConfigured() && <p className="admin-error">ANTHROPIC_API_KEY_CATERING is not set in Netlify, so calls are saved but not read yet.</p>}
        {quoReady && <QuoButtons connected={Boolean(quo)} />}
      </section>

      <section className="admin-applicant-block">
        <h2>Closed days</h2>
        <p className="admin-hint">
          Days a restaurant is closed beyond its usual hours (every location is already closed on Sundays). Customers who ask for a
          closed day get the closed date reply, and those days never count toward reply times.
        </p>
        {closures.length ? (
          <ul className="catering-closures">
            {closures.map((c) => (
              <li key={c.id}>
                <div>
                  <strong>{formatDayLong(c.date)}</strong>
                  <span className="admin-hint">
                    {' '}
                    {c.location ? locationLabel(c.location) : 'All locations'}
                    {c.reason ? ` · ${c.reason}` : ''}
                  </span>
                </div>
                <RemoveClosureButton id={c.id} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="admin-hint">No closed days added yet.</p>
        )}
        <h3 className="catering-subhead">Add a closed day</h3>
        <AddClosureForm />

        {suggestions.length > 0 && (
          <>
            <h3 className="catering-subhead">Suggested holidays (next 12 months)</h3>
            <p className="admin-hint">Add the ones you close for. They apply to all locations; add a single store above.</p>
            <ul className="catering-closures">
              {suggestions.map((h) => (
                <li key={h.date}>
                  <div>
                    <strong>{formatDayLong(h.date)}</strong>
                    <span className="admin-hint"> {h.reason}</span>
                  </div>
                  <AddSuggestionButton date={h.date} reason={h.reason} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
