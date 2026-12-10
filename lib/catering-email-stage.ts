import type { SupabaseClient } from '@supabase/supabase-js';
import { changedFields, planStageMove, type AutoAppliedInfo, type EmailProposal } from '@/lib/catering-email-proposal';
import { isOutgoing } from '@/lib/catering-email-parse';
import { syncLeadsToCalendar } from '@/lib/catering-calendar-sync';
import { labelOf, STAGES } from '@/lib/catering';
import { nyParts } from '@/lib/business-days';
import { formatPhone } from '@/lib/catering-customers';

// SERVER-ONLY. New mail can move its order's stage without staff: a reply staff
// sent moves a New order to Contacted, a quote with a total moves it to Quoted,
// the customer booking or paying moves it to Confirmed, and so on. The rules are
// in planStageMove (forward only, sure matches only, never Lost). Changes to
// order details still wait for staff in Catering > Inbox.

interface EmailRow {
  id: string;
  received_at: string;
  from_email: string | null;
  from_name: string | null;
  forwarded_by: string | null;
  to_emails: string | null;
  subject: string | null;
  channel?: 'email' | 'call';
  call_direction?: 'incoming' | 'outgoing' | null;
  call_phone?: string | null;
}

/** Returns what happened, or null when the email is left for staff as usual. */
export async function autoMoveStage(
  db: SupabaseClient,
  email: EmailRow,
  p: EmailProposal,
  leadId: string
): Promise<{ status: 'applied' | 'proposed'; auto: AutoAppliedInfo } | null> {
  const { data: order } = await db
    .from('catering_leads')
    .select('stage, event_date, event_time, guest_count, location, event_type, utensils_needed, not_verified, quoted_cents, final_cents, first_response_at')
    .eq('id', leadId)
    .maybeSingle();
  if (!order) return null;

  const plan = planStageMove(p, order, nyParts(new Date()).ymd);
  const isCall = email.channel === 'call';
  // Staff took part: a reply sent from the catering inbox, or any call on the catering line.
  const outgoing = isCall || isOutgoing(email.from_email, email.forwarded_by);
  // Anything else in the email still needs staff, unless the email only shows a stage.
  const nothingElse = changedFields(p.changes, order).length === 0;
  const auto: AutoAppliedInfo = { lead_id: leadId };

  if (plan.action === 'move') {
    const update: Record<string, unknown> = { stage: plan.to };
    if (plan.quoted_cents !== null) update.quoted_cents = plan.quoted_cents;
    const quoted = plan.quoted_cents ?? order.quoted_cents;
    if ((plan.to === 'confirmed' || plan.to === 'completed') && order.final_cents === null && quoted !== null) update.final_cents = quoted;
    // The reply-time measure counts from when staff actually wrote, not when this ran.
    if (order.stage === 'new' && !order.first_response_at) update.first_response_at = email.received_at;
    const { error } = await db.from('catering_leads').update(update).eq('id', leadId).eq('stage', order.stage);
    if (error) return null;
    await db.from('catering_lead_events').insert({
      lead_id: leadId,
      type: 'stage_change',
      from_stage: order.stage,
      to_stage: plan.to,
      body: [
        `Moved to ${labelOf(STAGES, plan.to)} automatically: ${p.stage_reason ?? p.summary}`,
        plan.quoted_cents !== null ? `Quoted total: $${(plan.quoted_cents / 100).toFixed(2)}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
      metadata: { email_id: email.id, auto: true, ...(plan.quoted_cents !== null ? { quoted_cents: plan.quoted_cents } : {}) },
    });
    auto.stage = { from: order.stage, to: plan.to };
    await syncLeadsToCalendar([leadId]);
  } else if (!(outgoing && plan.action === 'none')) {
    // Staff decide: a cancellation, an unsure match, or an incoming email that moves nothing.
    return null;
  }

  if (!nothingElse) return { status: 'proposed', auto };

  // Nothing left for staff: keep the email on the order's timeline and close it.
  const who = isCall
    ? `${email.call_direction === 'outgoing' ? 'Call to' : 'Call from'} ${email.call_phone ? formatPhone(email.call_phone) : 'the customer'}`
    : outgoing
    ? `Email sent to ${email.to_emails ?? 'the customer'}`
    : `Email from ${email.from_name ? `${email.from_name} <${email.from_email ?? ''}>` : email.from_email ?? 'unknown sender'}`;
  await db.from('catering_lead_events').insert({
    lead_id: leadId,
    type: 'note',
    body: [isCall ? who : `${who}: ${email.subject ?? '(no subject)'}`, p.summary, p.note].filter(Boolean).join('\n'),
    metadata: { email_id: email.id, auto: true },
  });
  return { status: 'applied', auto };
}
