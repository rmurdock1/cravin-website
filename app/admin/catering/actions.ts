'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireCateringStaff, requireOwner } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { logCateringAudit } from '@/lib/catering-server';
import { findOrCreateCustomer, normalizeEmail, normalizePhone } from '@/lib/catering-customers';
import { dollarsToCents } from '@/lib/catering-pricing';
import { isYmd } from '@/lib/business-days';
import {
  LOST_REASONS,
  PAYMENT_STATUSES,
  isEventType,
  isManualSource,
  isStage,
  labelOf,
  locationSlug,
  SOURCES,
  STAGES,
  BULK_STAGES,
  type Stage,
} from '@/lib/catering';

// Every change to a lead writes a timeline event (as the staff member, through
// RLS) and an audit_log row (service role). Stage timestamps such as
// first_response_at are set by a database trigger (migration 0010).

export type ActionState = { ok: boolean; message: string } | null;

const str = (fd: FormData, key: string, max: number) => {
  const v = String(fd.get(key) ?? '').trim().slice(0, max);
  return v.length ? v : null;
};

function refresh(leadId?: string) {
  revalidatePath('/admin/catering');
  revalidatePath('/admin');
  if (leadId) revalidatePath(`/admin/catering/${leadId}`);
}

type Ctx = Awaited<ReturnType<typeof requireCateringStaff>>;

async function addEvent(
  ctx: Ctx,
  leadId: string,
  event: { type: string; from_stage?: Stage | null; to_stage?: Stage | null; body?: string | null; metadata?: unknown }
) {
  await ctx.supabase.from('catering_lead_events').insert({ lead_id: leadId, actor_id: ctx.user.id, ...event });
}

async function moveStage(
  ctx: Ctx,
  leadId: string,
  to: Stage,
  extra: Record<string, unknown> = {},
  note?: string | null
): Promise<ActionState> {
  const { data: lead } = await ctx.supabase
    .from('catering_leads')
    .select('stage, quoted_cents, final_cents')
    .eq('id', leadId)
    .single();
  if (!lead) return { ok: false, message: 'Lead not found.' };
  if (lead.stage === to && !Object.keys(extra).length) return { ok: true, message: '' };

  const update: Record<string, unknown> = { stage: to, ...extra };
  if (to !== 'lost') update.lost_reason = null;
  const { error } = await ctx.supabase.from('catering_leads').update(update).eq('id', leadId);
  if (error) return { ok: false, message: error.message };

  if (lead.stage !== to) {
    await addEvent(ctx, leadId, {
      type: 'stage_change',
      from_stage: lead.stage,
      to_stage: to,
      body: note ?? null,
      metadata: Object.keys(extra).length ? extra : null,
    });
  }
  await logCateringAudit(ctx.user, 'catering_stage_change', 'catering_lead', leadId, { from: lead.stage, to, ...extra });
  refresh(leadId);
  return { ok: true, message: `Moved to ${labelOf(STAGES, to)}.` };
}

/** Stage buttons. Quoted needs an amount; Confirmed and Completed take the final
 *  (actual) amount and default it to the quote; Lost needs a reason. */
export async function changeStage(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const leadId = String(fd.get('id') ?? '');
  const to = fd.get('stage');
  if (!isStage(to)) return { ok: false, message: 'Unknown stage.' };

  const extra: Record<string, unknown> = {};
  if (to === 'quoted') {
    const quoted = dollarsToCents(str(fd, 'quoted', 20));
    if (quoted === null) return { ok: false, message: 'Enter the quote amount.' };
    extra.quoted_cents = quoted;
  }
  if (to === 'confirmed' || to === 'completed') {
    const final = dollarsToCents(str(fd, 'final', 20));
    if (final !== null) {
      extra.final_cents = final;
    } else {
      const { data } = await ctx.supabase.from('catering_leads').select('quoted_cents, final_cents').eq('id', leadId).single();
      if (data && data.final_cents === null && data.quoted_cents !== null) extra.final_cents = data.quoted_cents;
    }
  }
  if (to === 'lost') {
    const reason = str(fd, 'lost_reason', 40);
    if (!reason || !LOST_REASONS.some((r) => r.value === reason)) return { ok: false, message: 'Choose why it was lost.' };
    const detail = str(fd, 'lost_detail', 500);
    extra.lost_reason = detail ? `${reason}: ${detail}` : reason;
  }
  return moveStage(ctx, leadId, to, extra, str(fd, 'note', 2000));
}

export async function markContacted(leadId: string): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  return moveStage(ctx, leadId, 'contacted', {}, 'Marked contacted');
}

/** Logs a call on the timeline. A call counts as a reply, so a New lead moves to Contacted. */
export async function logCall(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const leadId = String(fd.get('id') ?? '');
  const note = str(fd, 'note', 2000);

  const { data: lead } = await ctx.supabase.from('catering_leads').select('stage').eq('id', leadId).single();
  if (!lead) return { ok: false, message: 'Lead not found.' };
  await addEvent(ctx, leadId, { type: 'call_logged', body: note });
  await logCateringAudit(ctx.user, 'catering_call_logged', 'catering_lead', leadId);
  if (lead.stage === 'new') return moveStage(ctx, leadId, 'contacted', {}, 'Call logged');
  refresh(leadId);
  return { ok: true, message: 'Call logged.' };
}

export async function addNote(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const leadId = String(fd.get('id') ?? '');
  const body = str(fd, 'body', 5000);
  if (!body) return { ok: false, message: 'Write a note first.' };
  await addEvent(ctx, leadId, { type: 'note', body });
  refresh(leadId);
  return { ok: true, message: 'Note added.' };
}

/** Records a field change on the timeline and in the audit log. */
async function recordChanges(ctx: Ctx, leadId: string, before: Record<string, unknown>, after: Record<string, unknown>) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of Object.keys(after)) {
    if ((before[k] ?? null) !== (after[k] ?? null)) changes[k] = { from: before[k] ?? null, to: after[k] ?? null };
  }
  if (!Object.keys(changes).length) return false;
  await addEvent(ctx, leadId, { type: 'field_change', metadata: changes });
  await logCateringAudit(ctx.user, 'catering_lead_update', 'catering_lead', leadId, changes);
  return true;
}

/** Quote, final amount, payment status and assignee. */
export async function saveDeal(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const leadId = String(fd.get('id') ?? '');
  const payment = String(fd.get('payment_status') ?? 'none');
  const assigned = str(fd, 'assigned_to', 64);

  const after = {
    quoted_cents: dollarsToCents(str(fd, 'quoted', 20)),
    final_cents: dollarsToCents(str(fd, 'final', 20)),
    payment_status: PAYMENT_STATUSES.some((p) => p.value === payment) ? payment : 'none',
    assigned_to: assigned,
  };
  const { data: before } = await ctx.supabase
    .from('catering_leads')
    .select('stage, quoted_cents, final_cents, payment_status, assigned_to')
    .eq('id', leadId)
    .single();
  if (!before) return { ok: false, message: 'Lead not found.' };
  if (before.stage === 'quoted' && after.quoted_cents === null) {
    return { ok: false, message: 'A quoted lead needs a quote amount.' };
  }

  const { error } = await ctx.supabase.from('catering_leads').update(after).eq('id', leadId);
  if (error) return { ok: false, message: error.message };
  await recordChanges(ctx, leadId, before, after);
  refresh(leadId);
  return { ok: true, message: 'Saved.' };
}

/** Event details staff may correct after talking to the customer. */
export async function saveDetails(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const leadId = String(fd.get('id') ?? '');
  const date = str(fd, 'event_date', 10);
  const guests = parseInt(str(fd, 'guest_count', 10) ?? '', 10);
  const type = str(fd, 'event_type', 40);
  const utensils = str(fd, 'utensils_needed', 5);

  const after = {
    location: locationSlug(str(fd, 'location', 60)),
    event_date: date && isYmd(date) ? date : null,
    event_time: str(fd, 'event_time', 40),
    guest_count: Number.isInteger(guests) && guests >= 1 ? guests : null,
    event_type: type && isEventType(type) ? type : null,
    utensils_needed: utensils === 'yes' ? true : utensils === 'no' ? false : null,
  };
  const { data: before } = await ctx.supabase
    .from('catering_leads')
    .select('location, event_date, event_time, guest_count, event_type, utensils_needed')
    .eq('id', leadId)
    .single();
  if (!before) return { ok: false, message: 'Lead not found.' };

  const { error } = await ctx.supabase.from('catering_leads').update(after).eq('id', leadId);
  if (error) return { ok: false, message: error.message };
  await recordChanges(ctx, leadId, before, after);
  refresh(leadId);
  return { ok: true, message: 'Saved.' };
}

/** Add a lead by hand (phone, walk-in, EZCater, email). */
export async function createManualLead(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const fullName = str(fd, 'full_name', 200);
  const rawEmail = str(fd, 'email', 254);
  const email = normalizeEmail(rawEmail);
  const phone = str(fd, 'phone', 40);
  const source = String(fd.get('source') ?? '');
  const stage = fd.get('stage');

  if (!fullName) return { ok: false, message: 'Name is required.' };
  if (rawEmail && !email) return { ok: false, message: 'That email address does not look right.' };
  if (!email && !normalizePhone(phone)) return { ok: false, message: 'Add an email or a phone number.' };
  if (!isManualSource(source)) return { ok: false, message: 'Choose where the lead came from.' };
  if (!isStage(stage) || stage === 'spam' || stage === 'lost') return { ok: false, message: 'Choose a stage.' };

  const quoted = dollarsToCents(str(fd, 'quoted', 20));
  const final = dollarsToCents(str(fd, 'final', 20));
  if (stage === 'quoted' && quoted === null) return { ok: false, message: 'A quoted lead needs a quote amount.' };

  const customer = await findOrCreateCustomer(ctx.supabase, {
    full_name: fullName,
    email,
    phone,
    company: str(fd, 'company', 200),
  });
  if ('error' in customer) return { ok: false, message: customer.error };

  const date = str(fd, 'event_date', 10);
  const guests = parseInt(str(fd, 'guest_count', 10) ?? '', 10);
  const type = str(fd, 'event_type', 40);
  const { data: lead, error } = await ctx.supabase
    .from('catering_leads')
    .insert({
      customer_id: customer.id,
      location: locationSlug(str(fd, 'location', 60)),
      source,
      stage,
      event_date: date && isYmd(date) ? date : null,
      event_time: str(fd, 'event_time', 40),
      guest_count: Number.isInteger(guests) && guests >= 1 ? guests : null,
      event_type: type && isEventType(type) ? type : null,
      message: str(fd, 'message', 5000),
      quoted_cents: quoted,
      final_cents: final ?? (stage === 'confirmed' || stage === 'completed' ? quoted : null),
      assigned_to: ctx.user.id,
    })
    .select('id')
    .single();
  if (error || !lead) return { ok: false, message: error?.message ?? 'Could not save the lead.' };

  // `created` events are system-only under RLS, so this one goes through the
  // service role with the staff member as the actor.
  await createAdminClient().from('catering_lead_events').insert({
    lead_id: lead.id,
    type: 'created',
    to_stage: stage,
    actor_id: ctx.user.id,
    body: `Added by hand (${labelOf(SOURCES, source)})`,
  });
  await logCateringAudit(ctx.user, 'catering_lead_create', 'catering_lead', lead.id, { source, stage });
  refresh();
  redirect(`/admin/catering/${lead.id}`);
}

export async function saveCustomer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const id = String(fd.get('id') ?? '');
  const fullName = str(fd, 'full_name', 200);
  const rawEmail = str(fd, 'email', 254);
  const email = normalizeEmail(rawEmail);
  if (!fullName) return { ok: false, message: 'Name is required.' };
  if (rawEmail && !email) return { ok: false, message: 'That email address does not look right.' };
  const phone = str(fd, 'phone', 40);

  const update = {
    full_name: fullName,
    email,
    phone: normalizePhone(phone) ?? phone,
    company: str(fd, 'company', 200),
    notes: str(fd, 'notes', 5000),
  };
  const { error } = await ctx.supabase.from('catering_customers').update(update).eq('id', id);
  if (error) {
    return {
      ok: false,
      message: error.code === '23505' ? 'Another customer already has that email.' : error.message,
    };
  }
  await logCateringAudit(ctx.user, 'catering_customer_update', 'catering_customer', id);
  revalidatePath(`/admin/catering/customers/${id}`);
  revalidatePath('/admin/catering/customers');
  return { ok: true, message: 'Saved.' };
}

/**
 * Permanently deletes a customer and every catering request from them (their
 * timelines go with the requests). Admins only. For people who were never real
 * customers, or who ask to be removed. Marking a request Spam is the gentler
 * option: it hides the person from the customer list without deleting anything.
 */
export async function deleteCustomer(id: string): Promise<ActionState> {
  const ctx = await requireOwner();
  const admin = createAdminClient();
  const { data: customer } = await admin.from('catering_customers').select('id').eq('id', id).maybeSingle();
  if (!customer) return { ok: false, message: 'That customer no longer exists.' };

  const { data: leads, error: leadErr } = await admin.from('catering_leads').delete().eq('customer_id', id).select('id, stage');
  if (leadErr) return { ok: false, message: leadErr.message };
  const { error } = await admin.from('catering_customers').delete().eq('id', id);
  if (error) return { ok: false, message: error.message };

  // No name or contact details in the audit entry: the point of deleting is that they are gone.
  await logCateringAudit(ctx.user, 'catering_customer_delete', 'catering_customer', id, {
    requests_deleted: leads?.length ?? 0,
    stages: (leads ?? []).map((l) => l.stage),
  });
  refresh();
  revalidatePath('/admin/catering/customers');
  redirect('/admin/catering/customers?deleted=1');
}

const BULK_MAX = 200;
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Moves the leads ticked on the board to one stage. Each lead gets its own
 *  timeline entry and audit row, as if moved one at a time. */
export async function bulkMoveStage(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const ids = [...new Set(fd.getAll('ids').map(String).filter(isUuid))];
  const to = fd.get('stage');
  if (!ids.length) return { ok: false, message: 'Tick at least one request first.' };
  if (ids.length > BULK_MAX) return { ok: false, message: `Move at most ${BULK_MAX} at a time.` };
  if (!isStage(to) || !BULK_STAGES.includes(to)) return { ok: false, message: 'Choose a stage.' };

  const extra: Record<string, unknown> = {};
  if (to === 'lost') {
    const reason = str(fd, 'lost_reason', 40);
    if (!reason || !LOST_REASONS.some((r) => r.value === reason)) return { ok: false, message: 'Choose why they were lost.' };
    extra.lost_reason = reason;
  }

  const { data: leads, error } = await ctx.supabase
    .from('catering_leads')
    .select('id, stage, quoted_cents, final_cents')
    .in('id', ids);
  if (error) return { ok: false, message: error.message };

  let moved = 0;
  const failed: string[] = [];
  for (const lead of leads ?? []) {
    if (lead.stage === to) continue;
    const own = { ...extra };
    // Same default as the single-lead buttons: the final amount starts as the quote.
    if ((to === 'confirmed' || to === 'completed') && lead.final_cents === null && lead.quoted_cents !== null) {
      own.final_cents = lead.quoted_cents;
    }
    const res = await moveStage(ctx, lead.id, to, own, 'Moved with others from the board');
    if (res?.ok) moved++;
    else failed.push(res?.message ?? 'unknown error');
  }
  refresh();
  const label = labelOf(STAGES, to);
  if (failed.length) {
    return { ok: false, message: `Moved ${moved} to ${label}. ${failed.length} could not be moved: ${failed[0]}` };
  }
  return { ok: true, message: moved ? `Moved ${moved} to ${label}.` : `Already in ${label}.` };
}

/** Clears the "not verified" flag once someone has checked an old order. */
export async function markVerified(leadId: string): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const { data: lead } = await ctx.supabase.from('catering_leads').select('not_verified').eq('id', leadId).single();
  if (!lead) return { ok: false, message: 'Lead not found.' };
  if (!lead.not_verified) return { ok: true, message: 'Already verified.' };
  const { error } = await ctx.supabase.from('catering_leads').update({ not_verified: false }).eq('id', leadId);
  if (error) return { ok: false, message: error.message };
  await recordChanges(ctx, leadId, { not_verified: true }, { not_verified: false });
  refresh(leadId);
  return { ok: true, message: 'Marked as verified. Its amounts now count in the totals.' };
}

/** Marks the old orders ticked on the board as verified, one timeline entry each. */
export async function bulkMarkVerified(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const ids = [...new Set(fd.getAll('ids').map(String).filter(isUuid))];
  if (!ids.length) return { ok: false, message: 'Tick at least one request first.' };
  if (ids.length > BULK_MAX) return { ok: false, message: `Verify at most ${BULK_MAX} at a time.` };

  const { data: leads, error } = await ctx.supabase.from('catering_leads').select('id').in('id', ids).eq('not_verified', true);
  if (error) return { ok: false, message: error.message };
  const todo = (leads ?? []).map((l) => l.id as string);
  if (!todo.length) return { ok: true, message: 'Already verified.' };

  const { error: upErr } = await ctx.supabase.from('catering_leads').update({ not_verified: false }).in('id', todo);
  if (upErr) return { ok: false, message: upErr.message };
  for (const id of todo) await recordChanges(ctx, id, { not_verified: true }, { not_verified: false });
  refresh();
  return { ok: true, message: `Marked ${todo.length} as verified. Their amounts now count in the totals.` };
}
