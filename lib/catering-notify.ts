import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, businessMinutesBetween, nyParts, type Closure } from '@/lib/business-days';
import { alertRecipientsFor, parseSettings, type CateringSettings } from '@/lib/catering';
import {
  buildAutoReply,
  buildReminder,
  buildStaffAlert,
  chooseVariant,
  closedNow,
  VARIANT_LABELS,
  type AutoReplyVariant,
  type Email,
  type EmailCustomer,
  type EmailLead,
} from '@/lib/catering-emails';
import { sendMail } from '@/lib/mail';

// Server-only: the catering emails that go out on their own. Every call takes
// the service-role client. Every email attempt, sent or failed, is written to
// the lead's timeline, so staff can see what the customer received.
//
// Nothing is sent while the `emails_enabled` setting is off (migration 0011).

const SITE_URL = (process.env.SITE_URL || 'https://www.cravinjc.com').replace(/\/$/, '');
export const leadAdminUrl = (id: string) => `${SITE_URL}/admin/catering/${id}`;

type Db = SupabaseClient;
type LeadRow = EmailLead & { stage: string; auto_reply_variant: string | null; auto_reply_sent_at: string | null; customer: EmailCustomer | null };

const LEAD_COLUMNS =
  'id, stage, location, event_date, event_time, guest_count, event_type, utensils_needed, message, cart, cart_total_cents, price_mismatch, created_at, auto_reply_variant, auto_reply_sent_at, customer:catering_customers(full_name, email, phone, company)';

async function loadRules(db: Db): Promise<{ settings: CateringSettings; closures: Closure[] }> {
  const from = addDays(nyParts(new Date()).ymd, -60);
  const [s, c] = await Promise.all([
    db.from('catering_settings').select('key, value'),
    db.from('business_closures').select('location, date, reason').gte('date', from),
  ]);
  return { settings: parseSettings(s.data), closures: (c.data ?? []) as Closure[] };
}

async function logEvent(db: Db, leadId: string, type: 'email_sent' | 'alert_sent', body: string, metadata: Record<string, unknown>) {
  const { error } = await db.from('catering_lead_events').insert({ lead_id: leadId, type, body, metadata });
  // A duplicate "sent" record for the same reminder is refused by a unique index; that is fine.
  if (error && error.code !== '23505') console.error('catering event insert failed:', error.message);
}

async function sendAutoReply(db: Db, lead: LeadRow, variant: AutoReplyVariant, settings: CateringSettings, closures: Closure[], now: Date) {
  const c = lead.customer;
  if (!c?.email) return;
  const email = buildAutoReply(lead, c, variant, now, closures);
  const res = await sendMail({
    to: [c.email],
    ...email,
    fromName: settings.replyFromName,
    replyTo: settings.replyTo,
    idempotencyKey: `catering-auto-reply-${lead.id}`,
  });
  const label = VARIANT_LABELS[variant];
  if (res.ok) {
    await db.from('catering_leads').update({ auto_reply_sent_at: new Date().toISOString() }).eq('id', lead.id);
    await logEvent(db, lead.id, 'email_sent', `Automatic reply (${label}) sent to ${c.email}`, {
      kind: 'auto_reply', variant, status: 'sent', provider_id: res.id, subject: email.subject,
    });
  } else {
    await logEvent(db, lead.id, 'email_sent', `Automatic reply (${label}) could not be sent: ${res.error}`, {
      kind: 'auto_reply', variant, status: 'failed', error: res.error,
    });
  }
}

async function sendStaffEmail(
  db: Db,
  lead: LeadRow,
  kind: 'new_lead' | 'reminder_1' | 'reminder_2',
  email: Email,
  to: string[],
  settings: CateringSettings
) {
  const res = await sendMail({
    to,
    ...email,
    fromName: settings.replyFromName,
    // Staff can hit Reply to answer the customer directly.
    replyTo: lead.customer?.email ?? settings.replyTo,
    idempotencyKey: `catering-${kind}-${lead.id}`,
  });
  const what = kind === 'new_lead' ? 'New lead alert' : kind === 'reminder_1' ? 'Reminder' : 'Second reminder';
  await logEvent(
    db,
    lead.id,
    'alert_sent',
    res.ok ? `${what} sent to ${to.join(', ')}` : `${what} could not be sent: ${res.error}`,
    res.ok ? { kind, status: 'sent', recipients: to.length, provider_id: res.id } : { kind, status: 'failed', error: res.error }
  );
}

/** Right after a website lead is saved: the customer's automatic reply and the
 *  staff alert, in parallel. Never throws. */
export async function notifyNewLead(db: Db, leadId: string, now = new Date()): Promise<void> {
  try {
    const { settings, closures } = await loadRules(db);
    if (!settings.emailsEnabled) return;
    const { data } = await db.from('catering_leads').select(LEAD_COLUMNS).eq('id', leadId).single();
    if (!data) return;
    const lead = data as unknown as LeadRow;
    const variant = chooseVariant(lead, now, settings, closures);
    await db.from('catering_leads').update({ auto_reply_variant: variant }).eq('id', lead.id);
    const customer = lead.customer ?? { full_name: 'Unknown', email: null, phone: null, company: null };
    await Promise.all([
      sendAutoReply(db, lead, variant, settings, closures, now),
      sendStaffEmail(db, lead, 'new_lead', buildStaffAlert(lead, customer, variant, leadAdminUrl(lead.id), closures), alertRecipientsFor(settings, lead.location), settings),
    ]);
  } catch (err) {
    console.error('notifyNewLead failed:', err instanceof Error ? err.message : err);
  }
}

interface EventRow {
  lead_id: string;
  type: string;
  metadata: { kind?: string; status?: string } | null;
}

/** The half-hourly job (see netlify/functions/catering-cron.mts):
 *  1. retries automatic replies and alerts that failed (3 tries in all),
 *  2. reminds staff about leads still New past the response limit (once at the
 *     limit, once at twice the limit), only while that store is open and only
 *     while the reminders setting is on (paused Dec 2026),
 *  3. once a day, compares Netlify Forms with the database. */
export async function runCateringCron(db: Db, now = new Date()): Promise<Record<string, number>> {
  const { settings, closures } = await loadRules(db);
  const out = { retried: 0, reminders: 0, missing: 0 };
  if (!settings.emailsEnabled) return out;

  const since = new Date(now.getTime() - 30 * 24 * 3600_000).toISOString();
  const { data: leadRows } = await db
    .from('catering_leads')
    .select(LEAD_COLUMNS)
    .gte('created_at', since)
    .neq('stage', 'spam');
  const leads = (leadRows ?? []) as unknown as LeadRow[];
  if (leads.length) {
    const { data: eventRows } = await db
      .from('catering_lead_events')
      .select('lead_id, type, metadata')
      .in('lead_id', leads.map((l) => l.id))
      .in('type', ['email_sent', 'alert_sent']);
    const events = (eventRows ?? []) as EventRow[];
    const count = (leadId: string, kind: string, status: string) =>
      events.filter((e) => e.lead_id === leadId && e.metadata?.kind === kind && e.metadata?.status === status).length;

    for (const lead of leads) {
      const customer = lead.customer ?? { full_name: 'Unknown', email: null, phone: null, company: null };
      const recent = now.getTime() - new Date(lead.created_at).getTime() < 24 * 3600_000;

      // 1. Retries. Only for a lead whose first attempt failed, so turning emails on
      //    never sends old leads a late "we got your request".
      if (recent && lead.auto_reply_variant && !lead.auto_reply_sent_at) {
        const failed = count(lead.id, 'auto_reply', 'failed');
        if (failed > 0 && failed < 3) {
          await sendAutoReply(db, lead, lead.auto_reply_variant as AutoReplyVariant, settings, closures, new Date(lead.created_at));
          out.retried++;
        }
      }
      const alertFailed = count(lead.id, 'new_lead', 'failed');
      if (recent && count(lead.id, 'new_lead', 'sent') === 0 && alertFailed > 0 && alertFailed < 3) {
        const variant = (lead.auto_reply_variant as AutoReplyVariant) ?? 'standard';
        await sendStaffEmail(db, lead, 'new_lead', buildStaffAlert(lead, customer, variant, leadAdminUrl(lead.id), closures), alertRecipientsFor(settings, lead.location), settings);
        out.retried++;
      }

      // 2. Reminders, for leads that arrived with an alert (not imported or
      //    hand-entered ones), while the store is open.
      if (!settings.remindersEnabled) continue;
      if (lead.stage !== 'new') continue;
      if (count(lead.id, 'new_lead', 'sent') === 0) continue;
      if (closedNow(lead.location, now, closures)) continue;
      const waited = businessMinutesBetween(lead.location, new Date(lead.created_at), now, closures);
      const limit = settings.responseSlaBusinessHours * 60;
      const which: 1 | 2 | null =
        waited >= limit && !count(lead.id, 'reminder_1', 'sent')
          ? 1
          : waited >= 2 * limit && !count(lead.id, 'reminder_2', 'sent')
            ? 2
            : null;
      if (!which) continue;
      const to = [...new Set([...alertRecipientsFor(settings, lead.location), ...settings.reminderRecipients])];
      await sendStaffEmail(db, lead, `reminder_${which}`, buildReminder(lead, customer, which, Math.round(waited / 60), leadAdminUrl(lead.id)), to, settings);
      out.reminders++;
    }
  }

  // 3. Daily, in the 8:00 to 8:29 am run.
  const ny = nyParts(now);
  if (ny.minutes >= 8 * 60 && ny.minutes < 8 * 60 + 30) out.missing = await checkNetlifyGap(db, settings, now);
  return out;
}

const NETLIFY_SITE_ID = '1a9c869c-9e68-41b9-bae7-1f26c07be1db';
const CATERING_FORMS = ['catering-order', 'catering-inquiry'];

/** Netlify Forms submissions from the last day that never reached the
 *  database. Emails the reminder recipients (or the alert recipients) a list.
 *  Needs NETLIFY_AUTH_TOKEN; without it the check is skipped. */
async function checkNetlifyGap(db: Db, settings: CateringSettings, now: Date): Promise<number> {
  const token = process.env.NETLIFY_AUTH_TOKEN;
  if (!token) return 0;
  const api = async (path: string) => {
    const res = await fetch(`https://api.netlify.com/api/v1${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Netlify API ${res.status}`);
    return res.json();
  };
  try {
    const from = now.getTime() - 25 * 3600_000;
    const to = now.getTime() - 3600_000;
    const forms = ((await api(`/sites/${NETLIFY_SITE_ID}/forms`)) as { id: string; name: string }[]).filter((f) =>
      CATERING_FORMS.includes(f.name)
    );
    const missing: string[] = [];
    for (const form of forms) {
      const subs = (await api(`/forms/${form.id}/submissions?per_page=100`)) as {
        id: string;
        created_at: string;
        data?: Record<string, string>;
      }[];
      for (const s of subs) {
        const t = new Date(s.created_at).getTime();
        if (t < from || t > to) continue;
        const name = String(s.data?.full_name ?? s.data?.name ?? '').trim();
        const email = String(s.data?.email ?? '').trim().toLowerCase();
        if (!email || /^test-/i.test(name)) continue;
        const { data: linked } = await db.from('catering_leads').select('id').eq('netlify_submission_id', s.id).maybeSingle();
        if (linked) continue;
        const { data: cust } = await db.from('catering_customers').select('id').eq('email', email).maybeSingle();
        if (cust) {
          const { count } = await db
            .from('catering_leads')
            .select('id', { count: 'exact', head: true })
            .eq('customer_id', cust.id)
            .gte('created_at', new Date(t - 10 * 60_000).toISOString())
            .lte('created_at', new Date(t + 10 * 60_000).toISOString());
          if (count) continue;
        }
        missing.push(`${name || 'No name'} (${email}), ${form.name}, ${new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York' })}`);
      }
    }
    if (missing.length) {
      const lines = [
        `${missing.length} catering request${missing.length > 1 ? 's' : ''} reached Netlify Forms in the last day but not the Catering board:`,
        ...missing.map((m) => `- ${m}`),
        'Netlify still emailed them, so nothing is lost. To add them to the board, run scripts/import-netlify-catering.mjs (see the README).',
      ];
      await sendMail({
        to: settings.reminderRecipients.length ? settings.reminderRecipients : settings.alertRecipients.default,
        subject: `Catering check: ${missing.length} request${missing.length > 1 ? 's' : ''} missing from the board`,
        text: lines.join('\n\n'),
        html: `<div style="font-family:Arial,sans-serif;font-size:15px">${lines.map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('')}</div>`,
        fromName: settings.replyFromName,
        idempotencyKey: `catering-gap-${nyParts(now).ymd}`,
      });
    }
    return missing.length;
  } catch (err) {
    console.error('catering gap check failed:', err instanceof Error ? err.message : err);
    return 0;
  }
}
