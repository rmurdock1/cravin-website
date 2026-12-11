import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { GMAIL_SCOPE, GOOGLE_CONNECTION_ID, gmailRequest, type GoogleResult } from '@/lib/google';
import { parseGmailMessage, contactsIn, isOutgoing, type GmailMessage, type TeamContacts } from '@/lib/catering-email-parse';
import { autoMoveStage } from '@/lib/catering-email-stage';
import { attachmentNamesFromBody, saveEmailDocuments } from '@/lib/catering-email-documents';
import { normalizeEmail, normalizePhone } from '@/lib/catering-customers';
import { aiConfigured, proposeForEmail, type CandidateOrder } from '@/lib/catering-email-ai';
import { addDays, nyParts } from '@/lib/business-days';
import { labelOf, locationLabel, STAGES } from '@/lib/catering';
import { signedToken } from '@/lib/cron-auth';
import { autoFillFromSweep } from '@/lib/catering-email-autofill';
import { brand } from '@/lib/site-data';

// SERVER-ONLY. Email intake: reads new mail in the catering@ inbox and asks
// Claude what each email means for the catering tool.
//
// How new mail is noticed:
// - Gmail push: Gmail tells Google Pub/Sub about every inbox change, and Pub/Sub
//   calls /api/google/gmail-push, which wakes the background worker
//   (netlify/functions/catering-email-worker.mts). The worker calls
//   /api/catering/email-intake once per email until none are left.
// - The 30-minute catering cron does the same, renews the Gmail watch (it stops
//   after 7 days) and retries anything that failed. Without Pub/Sub set up,
//   intake still works, just up to 30 minutes later.
//
// Gmail access is read-only. Nothing in the tool changes until staff apply a
// suggestion in Catering > Inbox (app/admin/catering/inbox).

export const GMAIL_TOPIC = process.env.GOOGLE_PUBSUB_TOPIC || 'projects/cravin-catering-tool/topics/catering-gmail';
const MAX_ATTEMPTS = 3;
const CLAIM_STALE_MS = 3 * 60_000;
/** When the history Gmail keeps has run out, look back this far instead. */
const CATCH_UP_QUERY = '{in:inbox in:sent} newer_than:3d';

function gmailError(res: GoogleResult, what: string) {
  const err = res.body?.error as { message?: string } | undefined;
  return `${what}: Gmail said ${res.status}${err?.message ? ` (${err.message})` : ''}`;
}

async function connection(db: SupabaseClient) {
  const { data } = await db
    .from('google_connections')
    .select('scopes, gmail_enabled, gmail_history_id, gmail_watch_expires_at')
    .eq('id', GOOGLE_CONNECTION_ID)
    .maybeSingle();
  return data as { scopes: string[]; gmail_enabled: boolean; gmail_history_id: string | null; gmail_watch_expires_at: string | null } | null;
}

const saveConnection = (db: SupabaseClient, fields: Record<string, unknown>) =>
  db.from('google_connections').update(fields).eq('id', GOOGLE_CONNECTION_ID);

// ---------- Turning intake on and off ----------

/** Asks Gmail to report inbox changes to Pub/Sub. Returns an error when push isn't
 *  set up (intake then runs on the 30-minute check). */
async function watch(): Promise<{ historyId: string; expires: string } | { error: string }> {
  const res = await gmailRequest('POST', '/watch', { topicName: GMAIL_TOPIC, labelIds: ['INBOX', 'SENT'], labelFilterBehavior: 'include' });
  if (res.status >= 300) return { error: gmailError(res, 'Instant updates are not set up') };
  return { historyId: String(res.body?.historyId), expires: new Date(Number(res.body?.expiration)).toISOString() };
}

export async function startEmailIntake(): Promise<{ ok: boolean; message: string }> {
  const db = createAdminClient();
  const conn = await connection(db);
  if (!conn) return { ok: false, message: 'Connect the catering Google account first.' };
  if (!conn.scopes.includes(GMAIL_SCOPE)) {
    return { ok: false, message: 'The connection does not include email yet. Click Connect again and allow Gmail.' };
  }
  const profile = await gmailRequest('GET', '/profile');
  if (profile.status >= 300) return { ok: false, message: gmailError(profile, 'Could not open the inbox') };

  const w = await watch();
  const { error } = await saveConnection(db, {
    gmail_enabled: true,
    // Start from now: mail already in the inbox is not read (forward it to catering@ to add it).
    gmail_history_id: conn.gmail_history_id ?? String(profile.body?.historyId),
    gmail_watch_expires_at: 'error' in w ? null : w.expires,
    last_error: 'error' in w ? `${w.error}. New mail is still read every 30 minutes.` : null,
    last_error_at: 'error' in w ? new Date().toISOString() : null,
  });
  if (error) return { ok: false, message: `Could not save: ${error.message}. Has migration 0015 been applied?` };
  return 'error' in w
    ? { ok: true, message: 'Email intake is on. Instant updates are not set up yet, so new mail is read every 30 minutes.' }
    : { ok: true, message: 'Email intake is on. New mail shows up in Catering > Inbox within a minute.' };
}

export async function stopEmailIntake(): Promise<{ ok: boolean; message: string }> {
  const db = createAdminClient();
  await gmailRequest('POST', '/stop').catch(() => null);
  await saveConnection(db, { gmail_enabled: false, gmail_watch_expires_at: null });
  return { ok: true, message: 'Email intake is off. Emails already in the Inbox stay there.' };
}

/** Gmail stops pushing after 7 days. The cron renews the watch a day early. */
async function renewWatchIfDue(db: SupabaseClient, conn: NonNullable<Awaited<ReturnType<typeof connection>>>) {
  const due = !conn.gmail_watch_expires_at || Date.parse(conn.gmail_watch_expires_at) < Date.now() + 24 * 3600_000;
  if (!due) return;
  const w = await watch();
  if (!('error' in w)) await saveConnection(db, { gmail_watch_expires_at: w.expires });
}

// ---------- Reading new mail ----------

async function storeMessage(db: SupabaseClient, id: string, sweep = false): Promise<boolean> {
  const res = await gmailRequest('GET', `/messages/${id}?format=full`);
  if (res.status === 404) return false; // deleted before we got to it
  if (res.status >= 300) throw new Error(gmailError(res, 'Could not read an email'));
  const p = parseGmailMessage(res.body as unknown as GmailMessage, sweep);
  const { attachments, skip_reason, ...row } = p;
  const { error } = await db.from('catering_emails').upsert(
    {
      ...row,
      body_text: attachments.length ? `${row.body_text}\n\n[Attachments: ${attachments.join(', ')}]` : row.body_text,
      status: skip_reason ? 'ignored' : 'pending',
      skip_reason,
      processed_at: skip_reason ? new Date().toISOString() : null,
      ...(sweep ? { from_sweep: true } : {}),
    },
    { onConflict: 'gmail_message_id', ignoreDuplicates: true }
  );
  if (error) throw new Error(error.message);
  return true;
}

/** Gmail history ids are big whole numbers sent as text. */
const laterHistoryId = (a: string, b: string) => a.length > b.length || (a.length === b.length && a > b);

/** Saves every inbox message, and every message staff sent, added since the last read. Returns how many were new. */
export async function fetchNewEmails(db: SupabaseClient): Promise<number> {
  const conn = await connection(db);
  if (!conn?.gmail_enabled || !conn.gmail_history_id) return 0;

  const ids = new Set<string>();
  let latest = conn.gmail_history_id;
  let pageToken: string | undefined;
  let expired = false;
  // Received mail, and replies staff sent from the catering inbox.
  for (const labelId of ['INBOX', 'SENT']) {
    if (expired) break;
    pageToken = undefined;
    do {
      const q = new URLSearchParams({ startHistoryId: conn.gmail_history_id, historyTypes: 'messageAdded', labelId });
      if (pageToken) q.set('pageToken', pageToken);
      const res = await gmailRequest('GET', `/history?${q}`);
      if (res.status === 404) {
        expired = true;
        break;
      }
      if (res.status >= 300) throw new Error(gmailError(res, 'Could not check the inbox'));
      for (const h of (res.body?.history as { messagesAdded?: { message: { id: string } }[] }[] | undefined) ?? []) {
        for (const m of h.messagesAdded ?? []) ids.add(m.message.id);
      }
      const at = String(res.body?.historyId ?? latest);
      if (laterHistoryId(at, latest)) latest = at;
      pageToken = res.body?.nextPageToken as string | undefined;
    } while (pageToken);
  }

  if (expired) {
    // Gmail keeps about a week of history. After a long gap, read the last few days instead.
    const list = await gmailRequest('GET', `/messages?${new URLSearchParams({ q: CATCH_UP_QUERY, maxResults: '100' })}`);
    for (const m of (list.body?.messages as { id: string }[] | undefined) ?? []) ids.add(m.id);
    const profile = await gmailRequest('GET', '/profile');
    latest = String(profile.body?.historyId ?? latest);
  }

  const { data: known } = ids.size
    ? await db.from('catering_emails').select('gmail_message_id').in('gmail_message_id', [...ids])
    : { data: [] };
  const seen = new Set((known ?? []).map((r: { gmail_message_id: string }) => r.gmail_message_id));
  let added = 0;
  for (const id of ids) {
    if (!seen.has(id) && (await storeMessage(db, id))) added++;
  }
  await saveConnection(db, { gmail_history_id: latest, gmail_checked_at: new Date().toISOString() });
  return added;
}

// ---------- The sweep of older mail ----------
// A one-off read of the last 6 months, started by an owner in Settings. It lists
// matching mail a page at a time (the worker calls back until done), stores it
// with from_sweep set, and Claude reads it after any new mail. What it finds
// only fills gaps on its own (lib/catering-email-autofill.ts).

export const SWEEP_QUERY = 'newer_than:180d -in:sent -in:drafts -in:chats -in:spam -in:trash -category:promotions -category:social';
const SWEEP_PAGE = 40;

export interface SweepState {
  gmail_sweep_status: 'listing' | 'reading' | 'done' | 'stopped' | null;
  gmail_sweep_query: string | null;
  gmail_sweep_page_token: string | null;
  gmail_sweep_listed: number;
  gmail_sweep_started_at: string | null;
}

/** Null before migration 0016. */
export async function sweepState(db: SupabaseClient): Promise<SweepState | null> {
  const { data, error } = await db
    .from('google_connections')
    .select('gmail_sweep_status, gmail_sweep_query, gmail_sweep_page_token, gmail_sweep_listed, gmail_sweep_started_at')
    .eq('id', GOOGLE_CONNECTION_ID)
    .maybeSingle();
  return error ? null : (data as SweepState | null);
}

export async function startSweep(): Promise<{ ok: boolean; message: string }> {
  const db = createAdminClient();
  const conn = await connection(db);
  if (!conn?.gmail_enabled) return { ok: false, message: 'Turn on email intake first.' };
  const state = await sweepState(db);
  if (!state) return { ok: false, message: 'Apply migration 0016 first.' };
  if (state.gmail_sweep_status === 'listing' || state.gmail_sweep_status === 'reading') {
    return { ok: false, message: 'The sweep is already running.' };
  }
  const { error } = await saveConnection(db, {
    gmail_sweep_status: 'listing',
    gmail_sweep_query: SWEEP_QUERY,
    gmail_sweep_page_token: null,
    gmail_sweep_listed: 0,
    gmail_sweep_started_at: new Date().toISOString(),
  });
  if (error) return { ok: false, message: error.message };
  await kickEmailWorker();
  return { ok: true, message: 'The sweep has started. It runs in the background; check back here for progress.' };
}

/** Stops listing and drops swept mail that has not been read yet. What was
 *  already applied stays. */
export async function stopSweep(): Promise<{ ok: boolean; message: string }> {
  const db = createAdminClient();
  await saveConnection(db, { gmail_sweep_status: 'stopped', gmail_sweep_page_token: null });
  await db
    .from('catering_emails')
    .update({ status: 'ignored', skip_reason: 'Not read: the sweep was stopped', processed_at: new Date().toISOString() })
    .eq('from_sweep', true)
    .in('status', ['pending', 'error']);
  return { ok: true, message: 'The sweep is stopped. What it already filled in stays.' };
}

async function listSweepPage(db: SupabaseClient, state: SweepState): Promise<number> {
  const q = new URLSearchParams({ q: state.gmail_sweep_query || SWEEP_QUERY, maxResults: String(SWEEP_PAGE) });
  if (state.gmail_sweep_page_token) q.set('pageToken', state.gmail_sweep_page_token);
  const res = await gmailRequest('GET', `/messages?${q}`);
  if (res.status >= 300) throw new Error(gmailError(res, 'Could not list older mail'));
  const ids = ((res.body?.messages as { id: string }[] | undefined) ?? []).map((m) => m.id);
  const { data: known } = ids.length
    ? await db.from('catering_emails').select('gmail_message_id').in('gmail_message_id', ids)
    : { data: [] };
  const seen = new Set((known ?? []).map((r: { gmail_message_id: string }) => r.gmail_message_id));
  const fresh = ids.filter((id) => !seen.has(id));
  let added = 0;
  for (let i = 0; i < fresh.length; i += 8) {
    const got = await Promise.all(fresh.slice(i, i + 8).map((id) => storeMessage(db, id, true)));
    added += got.filter(Boolean).length;
  }
  const next = (res.body?.nextPageToken as string | undefined) ?? null;
  await saveConnection(db, {
    gmail_sweep_page_token: next,
    gmail_sweep_listed: state.gmail_sweep_listed + added,
    ...(next ? {} : { gmail_sweep_status: 'reading' }),
  });
  return added;
}

async function finishSweepIfRead(db: SupabaseClient) {
  const { count } = await db
    .from('catering_emails')
    .select('id', { count: 'exact', head: true })
    .eq('from_sweep', true)
    .eq('status', 'pending');
  if (!count) await saveConnection(db, { gmail_sweep_status: 'done' });
}

/** Counts for Settings: how the sweep is going. */
export async function sweepCounts(db: SupabaseClient) {
  const statuses = ['pending', 'error', 'ignored', 'proposed', 'applied', 'dismissed'] as const;
  const rows = await Promise.all(
    statuses.map((s) =>
      db.from('catering_emails').select('id', { count: 'exact', head: true }).eq('from_sweep', true).eq('status', s)
    )
  );
  const out = Object.fromEntries(statuses.map((s, i) => [s, rows[i].count ?? 0])) as Record<(typeof statuses)[number], number>;
  const { data: cost } = await db.from('ai_usage').select('cost_usd').eq('feature', 'catering_email_sweep');
  return { ...out, cost: (cost ?? []).reduce((n: number, r: { cost_usd: number | null }) => n + Number(r.cost_usd ?? 0), 0) };
}

// ---------- Asking Claude ----------

interface LeadRow {
  id: string;
  customer_id: string;
  stage: string;
  event_date: string | null;
  guest_count: number | null;
  location: string | null;
  created_at: string;
  customer: { full_name: string; company: string | null; email: string | null; phone: string | null } | null;
}

const LEAD_SELECT =
  'id, customer_id, stage, event_date, guest_count, location, created_at, customer:catering_customers(full_name, company, email, phone)';

function candidateLine(l: LeadRow) {
  const c = l.customer;
  return [
    c ? `${c.full_name}${c.company ? `, ${c.company}` : ''}` : 'Unknown customer',
    c?.email ?? 'no email',
    c?.phone ?? 'no phone',
    `event ${l.event_date ?? 'date not set'}`,
    l.guest_count ? `${l.guest_count} guests` : 'guests not set',
    locationLabel(l.location),
    labelOf(STAGES, l.stage),
    `added ${l.created_at.slice(0, 10)}`,
  ].join(' | ');
}

/** Staff emails and phones, so a staff signature never matches a customer. */
async function teamContacts(db: SupabaseClient): Promise<TeamContacts> {
  const [staff, profiles] = await Promise.all([
    db.from('staff').select('email, phone'),
    db.from('profiles').select('email'),
  ]);
  const emails = new Set<string>();
  const phones = new Set<string>();
  for (const r of (staff.data ?? []) as { email: string | null; phone: string | null }[]) {
    const e = normalizeEmail(r.email);
    const p = normalizePhone(r.phone);
    if (e) emails.add(e);
    if (p) phones.add(p);
  }
  for (const r of (profiles.data ?? []) as { email: string | null }[]) {
    const e = normalizeEmail(r.email);
    if (e) emails.add(e);
  }
  return { emails, phones };
}

/** The customer the sender's email or phone points to, and the orders Claude may pick from. */
async function findCandidates(
  db: SupabaseClient,
  row: { from_email: string | null; to_emails: string | null; forwarded_by: string | null; channel?: string; call_phone?: string | null },
  body: string,
  sweptOn: string | null = null
) {
  const team = await teamContacts(db);
  // A call is matched by the other person's number only: what is said aloud is
  // too rough to search.
  const { emails, phones } =
    row.channel === 'call'
      ? { emails: [] as string[], phones: row.call_phone && !team.phones.has(row.call_phone) ? [row.call_phone] : [] }
      : contactsIn(row.from_email, body, { to: row.to_emails, forwarded: Boolean(row.forwarded_by), team });
  const [byEmail, byPhone] = await Promise.all([
    emails.length ? db.from('catering_customers').select('id, full_name, company, email, phone').in('email', emails).limit(10) : { data: [] },
    phones.length ? db.from('catering_customers').select('id, full_name, company, email, phone').in('phone', phones).limit(10) : { data: [] },
  ]);
  type Cust = { id: string; full_name: string; company: string | null; email: string | null; phone: string | null };
  // The most likely contact wins: contactsIn lists them in that order.
  const firstOf = (rows: Cust[] | null, keys: string[], col: 'email' | 'phone') =>
    keys.map((k) => rows?.find((c) => c[col] === k)).find(Boolean) ?? null;
  const viaEmail = firstOf(byEmail.data as Cust[] | null, emails, 'email');
  // As on the website forms: with an email in hand, a phone number only matches
  // a customer who has no email of their own (an office line is often shared).
  const phoneRows = ((byPhone.data as Cust[] | null) ?? []).filter((c) => !emails.length || !c.email);
  const customer = viaEmail ?? firstOf(phoneRows, phones, 'phone');
  const method: 'email' | 'phone' | null = viaEmail ? 'email' : customer ? 'phone' : null;

  let leads: LeadRow[];
  if (customer) {
    const { data } = await db
      .from('catering_leads')
      .select(LEAD_SELECT)
      .eq('customer_id', customer.id)
      .neq('stage', 'spam')
      .order('created_at', { ascending: false })
      .limit(12);
    leads = (data as unknown as LeadRow[]) ?? [];
  } else if (sweptOn) {
    // An older email from the sweep: offer orders with an event near when it was sent.
    const day = nyParts(new Date(sweptOn)).ymd;
    const { data } = await db
      .from('catering_leads')
      .select(LEAD_SELECT)
      .neq('stage', 'spam')
      .gte('event_date', addDays(day, -14))
      .lte('event_date', addDays(day, 180))
      .order('event_date', { ascending: true })
      .limit(60);
    leads = (data as unknown as LeadRow[]) ?? [];
  } else {
    // No contact on file: offer the open orders, newest first.
    const since = addDays(nyParts(new Date()).ymd, -14);
    const { data } = await db
      .from('catering_leads')
      .select(LEAD_SELECT)
      .in('stage', ['new', 'contacted', 'quoted', 'confirmed'])
      .or(`event_date.is.null,event_date.gte.${since}`)
      .order('created_at', { ascending: false })
      .limit(60);
    leads = (data as unknown as LeadRow[]) ?? [];
  }
  const candidates: CandidateOrder[] = leads.map((l, i) => ({
    ref: `O${i + 1}`,
    lead_id: l.id,
    customer_id: l.customer_id,
    line: candidateLine(l),
  }));
  return {
    customer,
    method,
    candidates,
    knownCustomer: customer ? `${customer.full_name}${customer.company ? `, ${customer.company}` : ''}` : null,
  };
}

interface EmailRow {
  id: string;
  gmail_message_id: string;
  attempts: number;
  received_at: string;
  from_email: string | null;
  from_name: string | null;
  forwarded_by: string | null;
  to_emails: string | null;
  subject: string | null;
  body_text: string | null;
  from_sweep?: boolean;
  channel?: 'email' | 'call';
  call_direction?: 'incoming' | 'outgoing' | null;
  call_phone?: string | null;
  call_duration?: number | null;
  call_summary?: string | null;
}

const CLAIM_COLUMNS = 'id, gmail_message_id, attempts, received_at, from_email, from_name, forwarded_by, to_emails, subject, body_text';
/** Added by migrations 0016 and 0017; older databases fall back to fewer columns. */
const CLAIM_EXTRAS = ['from_sweep, channel, call_direction, call_phone, call_duration, call_summary', 'from_sweep', ''];

/** Takes the oldest waiting email so no other worker reads it at the same time. */
async function claimNext(db: SupabaseClient): Promise<EmailRow | null> {
  const stale = new Date(Date.now() - CLAIM_STALE_MS).toISOString();
  for (let tries = 0; tries < 3; tries++) {
    const waiting = (columns: string) =>
      db
        .from('catering_emails')
        .select(columns)
        .in('status', ['pending', 'error'])
        .lt('attempts', MAX_ATTEMPTS)
        .or(`claimed_at.is.null,claimed_at.lt.${stale}`);
    // New mail first, then the sweep's older mail, each oldest first.
    let data: unknown = null;
    for (const extra of CLAIM_EXTRAS) {
      const q = waiting(extra ? `${CLAIM_COLUMNS}, ${extra}` : CLAIM_COLUMNS);
      const r = await (extra ? q.order('from_sweep', { ascending: true }) : q).order('received_at', { ascending: true }).limit(1);
      if (!r.error) {
        data = r.data;
        break;
      }
    }
    const row = (data as EmailRow[] | null)?.[0];
    if (!row) return null;
    const { data: got } = await db
      .from('catering_emails')
      .update({ attempts: row.attempts + 1, claimed_at: new Date().toISOString() })
      .eq('id', row.id)
      .eq('attempts', row.attempts)
      .select('id');
    if (got?.length) return row;
  }
  return null;
}

export type ProcessOutcome = 'proposed' | 'ignored' | 'failed' | 'none' | 'no_ai';

/** Reads one waiting email with Claude. */
export async function processNextEmail(db: SupabaseClient): Promise<ProcessOutcome> {
  if (!aiConfigured()) return 'no_ai';
  const row = await claimNext(db);
  if (!row) return 'none';
  try {
    const body = row.body_text ?? '';
    const found = await findCandidates(db, row, body, row.from_sweep ? row.received_at : null);
    const proposal = await proposeForEmail(
      db,
      row.id,
      {
        received_at: row.received_at,
        from_name: row.from_name,
        from_email: row.from_email,
        forwarded_by: row.forwarded_by,
        to: row.to_emails,
        subject: row.subject,
        body,
        attachments: attachmentNamesFromBody(body),
        outgoing: isOutgoing(row.from_email, row.forwarded_by),
        call:
          row.channel === 'call'
            ? {
                direction: row.call_direction ?? 'incoming',
                phone: row.call_phone ?? null,
                duration: row.call_duration ?? null,
                quoSummary: row.call_summary ?? null,
              }
            : undefined,
      },
      found.candidates,
      found.knownCustomer,
      row.from_sweep ? 'catering_email_sweep' : row.channel === 'call' ? 'catering_call_intake' : 'catering_email_intake'
    );
    const picked = found.candidates.find((c) => c.ref === proposal.lead_ref) ?? null;
    let status: 'proposed' | 'ignored' | 'applied' = proposal.about_catering ? 'proposed' : 'ignored';
    let customerId = picked?.customer_id ?? found.customer?.id ?? null;
    let sweepFields = {};
    if (row.from_sweep && proposal.about_catering) {
      // Older mail: fill gaps automatically; anything else waits for staff.
      const r = await autoFillFromSweep(db, row, proposal, { customerId, leadId: picked?.lead_id ?? null });
      status = r.status;
      customerId = r.customerId;
      sweepFields = { auto_applied: r.auto, ...(r.status === 'applied' ? { applied_lead_id: r.leadId } : {}) };
    } else if (proposal.about_catering && picked) {
      // New mail or a call: a clear stage change on an order Claude is sure about happens now.
      const r = await autoMoveStage(db, row, proposal, picked.lead_id);
      if (r) {
        status = r.status;
        sweepFields = { auto_applied: r.auto, ...(r.status === 'applied' ? { applied_lead_id: picked.lead_id } : {}) };
      }
    }
    if (proposal.about_catering && customerId && proposal.documents?.length) {
      // Invoices and order forms go to the customer's file now. A failure here
      // must not make Claude read the email again, so it is only logged.
      try {
        const leadId = picked && proposal.match_confidence === 'high' ? picked.lead_id : null;
        await saveEmailDocuments(db, row, proposal.documents, customerId, leadId);
      } catch (e) {
        console.error('email intake: saving attachments failed', row.id, e instanceof Error ? e.message : e);
      }
    }
    await db
      .from('catering_emails')
      .update({
        status,
        skip_reason: proposal.about_catering ? null : 'Not about catering',
        proposal,
        matched_customer_id: customerId,
        matched_lead_id: picked?.lead_id ?? null,
        match_method: found.method ?? (picked ? 'claude' : 'none'),
        error: null,
        claimed_at: null,
        processed_at: new Date().toISOString(),
        ...sweepFields,
      })
      .eq('id', row.id);
    return status === 'ignored' ? 'ignored' : 'proposed';
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('email intake:', row.id, message);
    await db
      .from('catering_emails')
      // claimed_at stays set, so the next try waits until the claim goes stale (a few minutes).
      .update({ status: 'error', error: message.slice(0, 500), claimed_at: new Date().toISOString() })
      .eq('id', row.id);
    return 'failed';
  }
}

export interface IntakeResult {
  fetched: number;
  proposed: number;
  ignored: number;
  failed: number;
  remaining: boolean;
  error?: string;
}

/** Reads new mail, then works through waiting emails until `budgetMs` is used up. Never throws. */
export async function runEmailIntake(budgetMs: number, opts: { fetch?: boolean; renew?: boolean } = {}): Promise<IntakeResult> {
  const out: IntakeResult = { fetched: 0, proposed: 0, ignored: 0, failed: 0, remaining: false };
  const stopAt = Date.now() + budgetMs;
  const db = createAdminClient();
  try {
    const conn = await connection(db);
    // Calls from the catering line wait in the same queue, so they are read even when Gmail is off.
    const sweep = conn?.gmail_enabled ? await sweepState(db) : null;
    if (conn?.gmail_enabled) {
      if (opts.renew) await renewWatchIfDue(db, conn);
      if (opts.fetch !== false) out.fetched = await fetchNewEmails(db);
      if (sweep?.gmail_sweep_status === 'listing' && Date.now() < stopAt - 25_000) out.fetched += await listSweepPage(db, sweep);
    }
    // One Claude call takes a few seconds; leave room so the last one can finish.
    while (Date.now() < stopAt - 15_000) {
      const r = await processNextEmail(db);
      if (r === 'none' || r === 'no_ai') break;
      if (r === 'proposed') out.proposed++;
      else if (r === 'ignored') out.ignored++;
      else if (r === 'failed') {
        // Stop here: a failure is usually not about one email (a bad key, an
        // outage), so the remaining tries wait for the next run.
        out.failed++;
        break;
      }
    }
    const { count } = await db
      .from('catering_emails')
      .select('id', { count: 'exact', head: true })
      .in('status', ['pending', 'error'])
      .lt('attempts', MAX_ATTEMPTS)
      .or(`claimed_at.is.null,claimed_at.lt.${new Date(Date.now() - CLAIM_STALE_MS).toISOString()}`);
    const after = conn?.gmail_enabled ? await sweepState(db) : null;
    if (after?.gmail_sweep_status === 'reading' && !(count ?? 0)) await finishSweepIfRead(db);
    out.remaining = (aiConfigured() && (count ?? 0) > 0) || after?.gmail_sweep_status === 'listing';
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e);
    console.error('email intake run:', out.error);
    await saveConnection(db, { last_error: out.error, last_error_at: new Date().toISOString() });
  }
  return out;
}

/** Wakes the background worker (up to 15 minutes, one email per step). Never throws. */
export async function kickEmailWorker(): Promise<void> {
  const token = signedToken('catering-email-worker');
  if (!token) return;
  const base = process.env.URL || brand.domain;
  try {
    await fetch(`${base}/.netlify/functions/catering-email-worker`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5_000),
    });
  } catch (e) {
    console.error('email worker kick failed:', e instanceof Error ? e.message : e);
  }
}

/** The address Pub/Sub pushes to. Owners copy it into the Pub/Sub subscription. */
export function gmailPushUrl(): string | null {
  const token = signedToken('gmail-push');
  return token ? `${brand.domain}/api/google/gmail-push?token=${token}` : null;
}
