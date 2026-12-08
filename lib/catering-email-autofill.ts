import type { SupabaseClient } from '@supabase/supabase-js';
import { CHANGE_FIELDS, planOrderFill, type AutoAppliedInfo, type EmailProposal, type OrderFillCurrent } from '@/lib/catering-email-proposal';
import { findOrCreateCustomer, normalizeEmail, normalizePhone } from '@/lib/catering-customers';
import { syncLeadsToCalendar } from '@/lib/catering-calendar-sync';
import { nyParts } from '@/lib/business-days';

// SERVER-ONLY. The sweep of older mail applies what Claude found only where it fills a gap: a customer's missing
// phone, company or email, an order detail that is still blank, or a past order
// that is not on file at all. Anything that would change data already on file
// is left for staff in Catering > Inbox. New mail never goes through here.

type AutoApplied = AutoAppliedInfo;

const timelineBody = (email: SweptEmail, p: EmailProposal) =>
  [
    `Email from ${email.from_name ? `${email.from_name} <${email.from_email ?? ''}>` : email.from_email ?? 'unknown sender'}: ${email.subject ?? '(no subject)'}`,
    p.summary,
    p.note,
    'Filled in automatically by the sweep of older email.',
  ]
    .filter(Boolean)
    .join('\n');

export interface SweptEmail {
  id: string;
  from_email: string | null;
  from_name: string | null;
  subject: string | null;
  body_text: string | null;
}

/** Fills gaps for one swept email. Returns 'applied' when nothing is left for
 *  staff, otherwise 'proposed' (customer gaps may still have been filled). */
export async function autoFillFromSweep(
  db: SupabaseClient,
  email: SweptEmail,
  p: EmailProposal,
  match: { customerId: string | null; leadId: string | null }
): Promise<{ status: 'applied' | 'proposed'; auto: AutoApplied | null; customerId: string | null; leadId: string | null }> {
  const auto: AutoApplied = {};
  let customerId = match.customerId;

  // 1. Customer details that are missing on file. Only when the person Claude
  // read about has the same email as the customer on file, so details from one
  // person never land on another.
  if (customerId) {
    const { data: c } = await db.from('catering_customers').select('email, phone, company').eq('id', customerId).maybeSingle();
    const mail = normalizeEmail(p.customer.email);
    if (c && mail && normalizeEmail(c.email) === mail) {
      const fill: Record<string, string> = {};
      const phone = normalizePhone(p.customer.phone);
      if (!c.phone && phone) fill.phone = phone;
      if (!c.company && p.customer.company) fill.company = p.customer.company;
      if (Object.keys(fill).length) {
        const { error } = await db.from('catering_customers').update(fill).eq('id', customerId);
        if (!error) auto.customer = Object.keys(fill);
      }
    }
  }

  // 2. The order.
  let current: OrderFillCurrent | null = null;
  if (match.leadId) {
    const { data } = await db
      .from('catering_leads')
      .select('stage, event_date, event_time, guest_count, location, event_type, utensils_needed')
      .eq('id', match.leadId)
      .maybeSingle();
    current = data;
  }
  let sameDateOrder = false;
  if (!current && customerId && p.changes.event_date) {
    const { count } = await db
      .from('catering_leads')
      .select('id', { count: 'exact', head: true })
      .eq('customer_id', customerId)
      .eq('event_date', p.changes.event_date);
    sameDateOrder = (count ?? 0) > 0;
  }
  const plan = planOrderFill(p, current, { today: nyParts(new Date()).ymd, customerKnown: Boolean(customerId), sameDateOrder });
  const done = (leadId: string | null) => ({ status: 'applied' as const, auto, customerId, leadId });
  const review = () => ({ status: 'proposed' as const, auto: Object.keys(auto).length ? auto : null, customerId, leadId: match.leadId });

  if (plan.action === 'review') return review();

  if (plan.action === 'fill' && match.leadId && current) {
    const keys = Object.keys(plan.fields);
    if (keys.length) {
      const { error } = await db.from('catering_leads').update(plan.fields).eq('id', match.leadId);
      if (error) return review();
      const changes = Object.fromEntries(keys.map((k) => [k, { from: null, to: (plan.fields as Record<string, unknown>)[k] }]));
      await db.from('catering_lead_events').insert({ lead_id: match.leadId, type: 'field_change', metadata: changes });
      auto.order = keys;
    }
    await db.from('catering_lead_events').insert({
      lead_id: match.leadId,
      type: 'note',
      body: timelineBody(email, p),
      metadata: { email_id: email.id, sweep: true },
    });
    auto.lead_id = match.leadId;
    if (keys.length) await syncLeadsToCalendar([match.leadId]);
    return done(match.leadId);
  }

  // plan.action === 'create': a past booked order that is not on file.
  if (!customerId) {
    const created = await findOrCreateCustomer(db, {
      full_name: p.customer.full_name!,
      email: p.customer.email,
      phone: p.customer.phone,
      company: p.customer.company,
    });
    if ('error' in created) return review();
    customerId = created.id;
  }
  const order = Object.fromEntries(CHANGE_FIELDS.map((f) => [f.key, p.changes[f.key]]).filter(([, v]) => v !== null));
  const { data: lead, error } = await db
    .from('catering_leads')
    .insert({ customer_id: customerId, source: 'email', stage: 'completed', message: (email.body_text ?? '').slice(0, 5000) || null, ...order })
    .select('id')
    .single();
  if (error || !lead) return review();
  await db.from('catering_lead_events').insert({
    lead_id: lead.id,
    type: 'created',
    to_stage: 'completed',
    body: `${timelineBody(email, p)}\nMarked Completed because the event date has passed.`,
    metadata: { email_id: email.id, sweep: true },
  });
  auto.new_order = true;
  auto.lead_id = lead.id;
  await syncLeadsToCalendar([lead.id]);
  return done(lead.id);
}
