import { requireOwner } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { formatDayLong, nyParts } from '@/lib/business-days';
import { locationLabel, parseSettings } from '@/lib/catering';
import { upcomingHolidays } from '@/lib/holidays';
import { mailConfigured } from '@/lib/mail';
import { CateringNav } from '../CateringNav';
import { AddClosureForm, AddSuggestionButton, RemoveClosureButton, SampleEmailButton, SettingsForm } from './SettingsForms';

export const dynamic = 'force-dynamic';

interface ClosureRow {
  id: string;
  location: string | null;
  date: string;
  reason: string | null;
}

export default async function CateringSettingsPage() {
  const { supabase, user } = await requireOwner();
  const today = nyParts(new Date()).ymd;
  const [{ data: rows }, { data: closureRows }] = await Promise.all([
    supabase.from('catering_settings').select('key, value'),
    supabase.from('business_closures').select('id, location, date, reason').gte('date', today).order('date'),
  ]);
  const settings = parseSettings(rows);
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
