'use server';

import { revalidatePath } from 'next/cache';
import { saveEmailDocuments } from '@/lib/catering-email-documents';
import { redirect } from 'next/navigation';
import { requireCateringStaff, requireOwner } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { logCateringAudit } from '@/lib/catering-server';
import { removeFromCalendar, syncCustomerToCalendar, syncLeadsToCalendar } from '@/lib/catering-calendar-sync';
import { findOrCreateCustomer, normalizeEmail, normalizePhone } from '@/lib/catering-customers';
import { dollarsToCents } from '@/lib/catering-pricing';
import { CHANGE_FIELDS, STAGE_PATH, type EmailProposal, type OrderChanges } from '@/lib/catering-email-proposal';
import { kickEmailWorker } from '@/lib/catering-email-sync';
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
  CATERING_DOC_BUCKET,
  isDocKind,
  type Stage,
} from '@/lib/catering';

// Every change to a lead writes a timeline event (as the staff member, through
// RLS) and an audit_log row (service role). Stage timestamps such as
// first_response_at are set by a database trigger (migration 0010). Changes that
// show on the catering@ Google Calendar (stage, date, time, guests, store,
// customer) sync it right away; a Google failure never blocks the change.

export type ActionState = { ok: boolean; message: string } | null;

const str = (fd: FormData, key: string, max: number) => {
  const v = String(fd.get(key) ?? '').trim().slice(0, max);
  return v.length ? v : null;
};

function refresh(leadId?: string) {
  // The whole catering section: an order also shows on its customer's profile,
  // the calendar and the inbox, so refreshing only the order page left the
  // customer profile showing the old stage.
  revalidatePath('/admin/catering', 'layout');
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
  note?: string | null,
  /** Bulk moves sync the calendar once at the end instead. */
  syncCalendar = true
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
  if (lead.stage !== to && syncCalendar) await syncLeadsToCalendar([leadId]);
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
  await syncLeadsToCalendar([leadId]);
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
  await syncLeadsToCalendar([lead.id]);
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
  await syncCustomerToCalendar(id);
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

  // Document rows go with the customer (cascade); their files are removed after.
  const { data: docs } = await admin.from('catering_documents').select('storage_path').eq('customer_id', id);
  // Take their orders off the calendar first; once the rows are gone there is no record of the events.
  const { data: onCalendar } = await admin.from('catering_leads').select('id').eq('customer_id', id).not('calendar_event_id', 'is', null);
  await removeFromCalendar((onCalendar ?? []).map((l) => l.id as string));
  const { data: leads, error: leadErr } = await admin.from('catering_leads').delete().eq('customer_id', id).select('id, stage');
  if (leadErr) return { ok: false, message: leadErr.message };
  const { error } = await admin.from('catering_customers').delete().eq('id', id);
  if (error) return { ok: false, message: error.message };
  const paths = (docs ?? []).map((d) => d.storage_path as string);
  if (paths.length) await admin.storage.from(CATERING_DOC_BUCKET).remove(paths);

  // No name or contact details in the audit entry: the point of deleting is that they are gone.
  await logCateringAudit(ctx.user, 'catering_customer_delete', 'catering_customer', id, {
    requests_deleted: leads?.length ?? 0,
    documents_deleted: paths.length,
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
  const movedIds: string[] = [];
  const failed: string[] = [];
  for (const lead of leads ?? []) {
    if (lead.stage === to) continue;
    const own = { ...extra };
    // Same default as the single-lead buttons: the final amount starts as the quote.
    if ((to === 'confirmed' || to === 'completed') && lead.final_cents === null && lead.quoted_cents !== null) {
      own.final_cents = lead.quoted_cents;
    }
    const res = await moveStage(ctx, lead.id, to, own, 'Moved with others from the board', false);
    if (res?.ok) {
      moved++;
      movedIds.push(lead.id);
    }
    else failed.push(res?.message ?? 'unknown error');
  }
  await syncLeadsToCalendar(movedIds);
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

// ---------- Documents (invoices and other files on a customer) ----------
// The browser uploads the file straight to the private bucket with the staff
// member's own session (storage RLS applies), then records it here.

const DOC_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}-[\w.\-]{1,120}$/i;

function docRefresh(customerId: string, leadId: string | null) {
  revalidatePath(`/admin/catering/customers/${customerId}`);
  if (leadId) revalidatePath(`/admin/catering/${leadId}`);
}

export async function recordCateringDocument(input: {
  customer_id: string;
  lead_id: string | null;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  kind: string;
  title: string;
  invoice_number: string;
  amount: string;
  paid_on: string;
  payment_method: string;
}): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const trim = (v: string, max: number) => (v ?? '').trim().slice(0, max) || null;
  const removeUpload = () => ctx.supabase.storage.from(CATERING_DOC_BUCKET).remove([input.storage_path]);

  if (!isUuid(input.customer_id) || (input.lead_id && !isUuid(input.lead_id))) return { ok: false, message: 'Unknown customer or order.' };
  if (!DOC_PATH.test(input.storage_path) || !input.storage_path.startsWith(`${input.customer_id}/`)) {
    return { ok: false, message: 'That upload path is not valid.' };
  }
  if (!isDocKind(input.kind)) return { ok: false, message: 'Choose what kind of file this is.' };
  const paidOn = trim(input.paid_on, 10);
  if (paidOn && !isYmd(paidOn)) return { ok: false, message: 'Paid on must be a date.' };

  if (input.lead_id) {
    const { data: lead } = await ctx.supabase.from('catering_leads').select('customer_id').eq('id', input.lead_id).maybeSingle();
    if (lead?.customer_id !== input.customer_id) {
      await removeUpload();
      return { ok: false, message: 'That order belongs to a different customer.' };
    }
  }

  const { error } = await ctx.supabase.from('catering_documents').insert({
    customer_id: input.customer_id,
    lead_id: input.lead_id || null,
    kind: input.kind,
    title: trim(input.title, 200) ?? input.file_name.slice(0, 200),
    invoice_number: trim(input.invoice_number, 40),
    amount_cents: dollarsToCents(trim(input.amount, 20)),
    paid_on: paidOn,
    payment_method: trim(input.payment_method, 80),
    storage_path: input.storage_path,
    file_name: input.file_name.slice(0, 200),
    mime_type: input.mime_type,
    size_bytes: input.size_bytes,
    uploaded_by: ctx.user.id,
  });
  if (error) {
    await removeUpload(); // don't strand the file
    return { ok: false, message: `Couldn't save the file: ${error.message}` };
  }

  await logCateringAudit(ctx.user, 'catering_document_add', 'catering_customer', input.customer_id, {
    lead_id: input.lead_id,
    kind: input.kind,
  });
  docRefresh(input.customer_id, input.lead_id);
  return { ok: true, message: 'Saved.' };
}

/** The bucket is private, so a 60 second signed link is the only way to open a file. Every view is logged. */
export async function getCateringDocumentUrl(id: string): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const ctx = await requireCateringStaff();
  if (!isUuid(id)) return { ok: false, message: 'File not found.' };
  const { data: doc } = await ctx.supabase
    .from('catering_documents')
    .select('storage_path, customer_id')
    .eq('id', id)
    .maybeSingle();
  if (!doc) return { ok: false, message: 'File not found.' };

  const { data, error } = await ctx.supabase.storage.from(CATERING_DOC_BUCKET).createSignedUrl(doc.storage_path, 60);
  if (error || !data) return { ok: false, message: error?.message ?? 'Could not open the file.' };

  await logCateringAudit(ctx.user, 'catering_document_view', 'catering_customer', doc.customer_id, { document_id: id });
  return { ok: true, url: data.signedUrl };
}

export async function deleteCateringDocument(id: string): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  if (!isUuid(id)) return { ok: false, message: 'File not found.' };
  const { data: doc } = await ctx.supabase
    .from('catering_documents')
    .select('storage_path, customer_id, lead_id, kind')
    .eq('id', id)
    .maybeSingle();
  if (!doc) return { ok: false, message: 'File not found.' };

  // Row first, so a failed delete never leaves a row pointing at a missing file.
  const { error } = await ctx.supabase.from('catering_documents').delete().eq('id', id);
  if (error) return { ok: false, message: error.message };
  await ctx.supabase.storage.from(CATERING_DOC_BUCKET).remove([doc.storage_path]);

  await logCateringAudit(ctx.user, 'catering_document_delete', 'catering_customer', doc.customer_id, {
    lead_id: doc.lead_id,
    kind: doc.kind,
  });
  docRefresh(doc.customer_id, doc.lead_id);
  return { ok: true, message: 'Deleted.' };
}

// ---------- Email intake (Catering > Inbox) ----------
// Claude's suggestions are applied only here, by a staff member, with the
// fields they ticked. Emails are read and marked through the service role
// (staff have read-only access to catering_emails); order changes go through
// the staff session like every other change above.

function refreshInbox(leadId?: string) {
  refresh(leadId);
  revalidatePath('/admin/catering/inbox');
}

/** The value of one ticked field from the Inbox form, checked like saveDetails does. */
function emailFieldValue(key: keyof OrderChanges, raw: string | null): OrderChanges[keyof OrderChanges] {
  if (raw === null) return null;
  switch (key) {
    case 'event_date':
      return isYmd(raw) ? raw : null;
    case 'guest_count': {
      const n = parseInt(raw, 10);
      return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : null;
    }
    case 'location':
      return locationSlug(raw);
    case 'event_type':
      return isEventType(raw) ? raw : null;
    case 'utensils_needed':
      return raw === 'yes' ? true : raw === 'no' ? false : null;
    default:
      return raw.slice(0, 40);
  }
}

export async function applyEmail(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const admin = createAdminClient();
  const emailId = String(fd.get('id') ?? '');
  const { data: email } = await admin
    .from('catering_emails')
    .select('id, gmail_message_id, status, subject, from_email, from_name, body_text, proposal, matched_customer_id')
    .eq('id', emailId)
    .maybeSingle();
  if (!email) return { ok: false, message: 'Email not found.' };
  if (email.status === 'applied') return { ok: false, message: 'This email was already applied.' };
  const proposal = (email.proposal ?? null) as EmailProposal | null;

  const changes: Partial<OrderChanges> = {};
  for (const f of CHANGE_FIELDS) {
    if (fd.get(`use_${f.key}`) !== 'on') continue;
    const v = emailFieldValue(f.key, str(fd, `val_${f.key}`, 60));
    if (v === null) return { ok: false, message: `${f.label}: that value does not look right.` };
    (changes as Record<string, unknown>)[f.key] = v;
  }
  const stage = fd.get('use_stage') === 'on' ? proposal?.stage ?? null : null;
  const note = fd.get('use_note') === 'on' ? str(fd, 'note', 2000) : null;
  const from = email.from_name ? `${email.from_name} <${email.from_email ?? ''}>` : email.from_email ?? 'unknown sender';
  const heading = email.gmail_message_id.startsWith('quo:') ? email.subject ?? 'Phone call' : `Email from ${from}: ${email.subject ?? '(no subject)'}`;
  const timelineNote = [heading, proposal?.summary, note].filter(Boolean).join('\n');

  const target = String(fd.get('target') ?? 'new');
  let leadId: string;
  let customerId: string | null = email.matched_customer_id;

  if (target !== 'new') {
    const { data: before } = await ctx.supabase
      .from('catering_leads')
      .select('id, customer_id, location, event_date, event_time, guest_count, event_type, utensils_needed')
      .eq('id', target)
      .maybeSingle();
    if (!before) return { ok: false, message: 'That order was not found.' };
    leadId = before.id;
    customerId = before.customer_id;
    if (Object.keys(changes).length) {
      const { error } = await ctx.supabase.from('catering_leads').update(changes).eq('id', leadId);
      if (error) return { ok: false, message: error.message };
      await recordChanges(ctx, leadId, before, changes);
    }
    await addEvent(ctx, leadId, { type: 'note', body: timelineNote, metadata: { email_id: email.id } });
  } else {
    if (!customerId) {
      const fullName = str(fd, 'cust_full_name', 200);
      const rawEmail = str(fd, 'cust_email', 254);
      const phone = str(fd, 'cust_phone', 40);
      if (!fullName) return { ok: false, message: 'Add the customer’s name.' };
      if (rawEmail && !normalizeEmail(rawEmail)) return { ok: false, message: 'That email address does not look right.' };
      if (!normalizeEmail(rawEmail) && !normalizePhone(phone)) return { ok: false, message: 'Add an email or a phone number for the customer.' };
      const customer = await findOrCreateCustomer(ctx.supabase, {
        full_name: fullName,
        email: rawEmail,
        phone,
        company: str(fd, 'cust_company', 200),
      });
      if ('error' in customer) return { ok: false, message: customer.error };
      customerId = customer.id;
    }
    const { data: lead, error } = await ctx.supabase
      .from('catering_leads')
      .insert({
        customer_id: customerId,
        source: 'email',
        stage: 'new',
        message: (email.body_text ?? '').slice(0, 5000) || null,
        assigned_to: ctx.user.id,
        ...changes,
      })
      .select('id')
      .single();
    if (error || !lead) return { ok: false, message: error?.message ?? 'Could not add the order.' };
    leadId = lead.id;
    await admin.from('catering_lead_events').insert({
      lead_id: leadId,
      type: 'created',
      to_stage: 'new',
      actor_id: ctx.user.id,
      body: timelineNote,
      metadata: { email_id: email.id },
    });
    await logCateringAudit(ctx.user, 'catering_lead_create', 'catering_lead', leadId, { source: 'email', email_id: email.id });
  }

  if (stage === 'lost') {
    await moveStage(ctx, leadId, 'lost', { lost_reason: 'other: Cancelled by email' }, 'Cancelled by email', false);
  } else if (stage) {
    // Forward only: an older email never pulls an order back.
    const { data } = await ctx.supabase.from('catering_leads').select('stage, quoted_cents, final_cents').eq('id', leadId).single();
    const at = STAGE_PATH.indexOf((data?.stage ?? 'new') as (typeof STAGE_PATH)[number]);
    if (data && at >= 0 && STAGE_PATH.indexOf(stage) > at) {
      const extra: Record<string, unknown> = {};
      const quoted = proposal?.quote_amount != null ? Math.round(proposal.quote_amount * 100) : null;
      if (stage === 'quoted' && quoted !== null) extra.quoted_cents = quoted;
      const q = quoted ?? data.quoted_cents;
      if ((stage === 'confirmed' || stage === 'completed') && data.final_cents === null && q !== null) extra.final_cents = q;
      if (stage !== 'quoted' || extra.quoted_cents !== undefined || data.quoted_cents !== null) {
        await moveStage(ctx, leadId, stage, extra, `${labelOf(STAGES, stage)} by email`, false);
      }
    }
  }

  await admin
    .from('catering_emails')
    .update({
      status: 'applied',
      applied_lead_id: leadId,
      matched_customer_id: customerId,
      reviewed_by: ctx.user.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', email.id);
  // Invoices Claude found that weren't saved at intake (the customer was new then).
  let docNote = '';
  if (customerId && proposal?.documents?.length) {
    try {
      await saveEmailDocuments(admin, email, proposal.documents, customerId, leadId);
    } catch (e) {
      docNote = ' The attached invoice could not be saved; add it from the customer page.';
      console.error('apply email: saving attachments failed', email.id, e instanceof Error ? e.message : e);
    }
  }
  await logCateringAudit(ctx.user, 'catering_email_apply', 'catering_email', email.id, {
    lead_id: leadId,
    new_order: target === 'new',
    fields: Object.keys(changes),
    stage,
  });
  await syncLeadsToCalendar([leadId]);
  refreshInbox(leadId);
  return { ok: true, message: (target === 'new' ? 'Added as a new order.' : 'Applied to the order.') + docNote };
}

/** Dismiss (not needed), move a skipped email back to review, or read a failed one again. */
export async function reviewEmail(id: string, action: 'dismiss' | 'review' | 'retry'): Promise<ActionState> {
  const ctx = await requireCateringStaff();
  const admin = createAdminClient();
  const update =
    action === 'dismiss'
      ? { status: 'dismissed', reviewed_by: ctx.user.id, reviewed_at: new Date().toISOString() }
      : action === 'review'
        ? { status: 'proposed', reviewed_by: null, reviewed_at: null }
        : { status: 'pending', attempts: 0, error: null, claimed_at: null };
  const { error } = await admin.from('catering_emails').update(update).eq('id', id).neq('status', 'applied');
  if (error) return { ok: false, message: error.message };
  await logCateringAudit(ctx.user, `catering_email_${action}`, 'catering_email', id);
  if (action === 'retry') await kickEmailWorker();
  refreshInbox();
  return {
    ok: true,
    message: action === 'dismiss' ? 'Dismissed.' : action === 'review' ? 'Moved to To review.' : 'Reading it again. Refresh in a minute.',
  };
}
