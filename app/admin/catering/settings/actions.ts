'use server';

import { revalidatePath } from 'next/cache';
import { requireOwner } from '@/lib/admin-auth';
import { logCateringAudit } from '@/lib/catering-server';
import { isYmd, nyParts } from '@/lib/business-days';
import { locations } from '@/lib/site-data';
import { DEFAULT_SETTINGS, parseSettings } from '@/lib/catering';
import { buildAutoReply, buildStaffAlert, type EmailLead } from '@/lib/catering-emails';
import { mailConfigured, sendMail } from '@/lib/mail';
import type { ActionState } from '../actions';

// Owner-only catering settings and closure dates. Writes go through the
// owner's own session, so RLS (owner-only update) enforces the same rule.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "a@x.com, b@y.com" (commas, spaces or new lines) -> clean list, or an error. */
function parseEmails(raw: string, label: string): string[] | string {
  const parts = raw.split(/[\s,;]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
  const bad = parts.find((p) => !EMAIL_RE.test(p));
  if (bad) return `${label}: "${bad}" is not an email address.`;
  return [...new Set(parts)];
}

function refresh() {
  revalidatePath('/admin/catering/settings');
  revalidatePath('/admin/catering');
  revalidatePath('/admin');
}

export async function saveSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOwner();
  const get = (k: string) => String(fd.get(k) ?? '').trim();

  const sla = Number(get('response_sla_business_hours'));
  if (!Number.isInteger(sla) || sla < 1 || sla > 24) return { ok: false, message: 'Response time limit must be 1 to 24 business hours.' };
  const minDays = Number(get('min_lead_business_days'));
  if (!Number.isInteger(minDays) || minDays < 1 || minDays > 14) return { ok: false, message: 'Minimum notice must be 1 to 14 business days.' };

  const alertDefault = parseEmails(get('alert_default'), 'Alert recipients');
  if (typeof alertDefault === 'string') return { ok: false, message: alertDefault };
  if (!alertDefault.length) return { ok: false, message: 'Add at least one alert recipient.' };
  const alertRecipients: Record<string, string[]> = { default: alertDefault };
  const reviewLinks: Record<string, string> = {};
  for (const l of locations) {
    const list = parseEmails(get(`alert_${l.id}`), `${l.shortName} alerts`);
    if (typeof list === 'string') return { ok: false, message: list };
    if (list.length) alertRecipients[l.id] = list;
    const link = get(`review_${l.id}`);
    if (link) {
      if (!/^https:\/\/\S+$/.test(link)) return { ok: false, message: `${l.shortName} review link must start with https://` };
      reviewLinks[l.id] = link.slice(0, 500);
    }
  }
  const reminders = parseEmails(get('reminder_recipients'), 'Reminder recipients');
  if (typeof reminders === 'string') return { ok: false, message: reminders };

  const replyTo = get('reply_to').toLowerCase();
  if (!EMAIL_RE.test(replyTo)) return { ok: false, message: 'Reply-to must be an email address.' };
  const fromName = get('reply_from_name').slice(0, 80) || DEFAULT_SETTINGS.replyFromName;

  const values: Record<string, unknown> = {
    emails_enabled: fd.get('emails_enabled') === 'on',
    response_sla_business_hours: sla,
    min_lead_business_days: minDays,
    alert_recipients: alertRecipients,
    reminder_recipients: reminders,
    review_links: reviewLinks,
    reply_from_name: fromName,
    reply_to: replyTo,
  };

  for (const [key, value] of Object.entries(values)) {
    const { data, error } = await ctx.supabase
      .from('catering_settings')
      .update({ value, updated_by: ctx.user.id })
      .eq('key', key)
      .select('key');
    if (error) return { ok: false, message: error.message };
    if (!data?.length) return { ok: false, message: `Setting "${key}" is missing. Apply migration 0011 in Supabase first.` };
  }
  await logCateringAudit(ctx.user, 'catering_settings_update', 'catering_settings', 'catering', values);
  refresh();
  return { ok: true, message: values.emails_enabled ? 'Saved. Catering emails are on.' : 'Saved. Catering emails are off.' };
}

export async function addClosure(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireOwner();
  const date = String(fd.get('date') ?? '').trim();
  const loc = String(fd.get('location') ?? '').trim();
  const reason = String(fd.get('reason') ?? '').trim().slice(0, 100) || null;
  if (!isYmd(date)) return { ok: false, message: 'Pick a date.' };
  if (date < nyParts(new Date()).ymd) return { ok: false, message: 'That date has already passed.' };
  const location = loc && locations.some((l) => l.id === loc) ? loc : null;

  const { data, error } = await ctx.supabase
    .from('business_closures')
    .insert({ date, location, reason, created_by: ctx.user.id })
    .select('id')
    .single();
  if (error) {
    return { ok: false, message: error.code === '23505' ? 'That closure is already on the list.' : error.message };
  }
  await logCateringAudit(ctx.user, 'closure_add', 'business_closure', data.id, { date, location, reason });
  refresh();
  return { ok: true, message: '' };
}

export async function removeClosure(id: string): Promise<ActionState> {
  const ctx = await requireOwner();
  const { data, error } = await ctx.supabase.from('business_closures').delete().eq('id', id).select('date, location, reason');
  if (error) return { ok: false, message: error.message };
  if (data?.length) await logCateringAudit(ctx.user, 'closure_remove', 'business_closure', id, data[0]);
  refresh();
  return { ok: true, message: '' };
}

/** Sends the owner a sample of each automatic email, to their own address, so
 *  the wording can be checked before customers get it. Works with emails off. */
export async function sendSampleEmails(): Promise<ActionState> {
  const ctx = await requireOwner();
  if (!mailConfigured()) return { ok: false, message: 'RESEND_API_KEY is not set in Netlify yet, so nothing can be sent.' };
  const to = ctx.user.email;
  if (!to) return { ok: false, message: 'Your account has no email address.' };

  const { data: rows } = await ctx.supabase.from('catering_settings').select('key, value');
  const settings = parseSettings(rows);
  const now = new Date();
  const today = nyParts(now).ymd;
  const plusDays = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
  const nextSunday = plusDays(((7 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7) || 7);

  const sample: EmailLead = {
    id: 'sample',
    location: 'ossining',
    event_date: plusDays(10),
    event_time: '12:30 PM',
    guest_count: 25,
    event_type: 'corporate',
    utensils_needed: true,
    message: 'Can you include extra hot sauce on the side?',
    cart: [
      { id: 'jerk-chicken', name: 'Jerk Chicken', size: 'full', qty: 2, price_cents: 17500 },
      { id: 'rice-and-peas', name: 'Rice and Peas', size: 'half', qty: 1, price_cents: 6000 },
    ],
    cart_total_cents: 41000,
    created_at: now.toISOString(),
  };
  const customer = { full_name: 'Sample Customer', email: to, phone: '(914) 555-0100', company: 'Sample Company' };

  const emails = [
    buildAutoReply(sample, customer, 'standard', now, []),
    buildAutoReply({ ...sample, event_date: nextSunday }, customer, 'closed_date', now, []),
    buildAutoReply({ ...sample, event_date: plusDays(1) }, customer, 'short_notice', now, []),
    buildStaffAlert(sample, customer, 'standard', 'https://www.cravinjc.com/admin/catering', []),
    buildAutoReply({ ...sample, location: null }, customer, 'standard', now, []),
    buildStaffAlert({ ...sample, location: null }, customer, 'standard', 'https://www.cravinjc.com/admin/catering', []),
  ];
  const results = await Promise.all(
    emails.map((e) =>
      sendMail({ to: [to], subject: `[Sample] ${e.subject}`, text: e.text, html: e.html, fromName: settings.replyFromName, replyTo: settings.replyTo })
    )
  );
  const failed = results.find((r) => !r.ok);
  if (failed && !failed.ok) return { ok: false, message: `Could not send: ${failed.error}` };
  return { ok: true, message: `Sent ${emails.length} sample emails to ${to}.` };
}
