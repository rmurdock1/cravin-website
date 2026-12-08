import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { calendarRequest, GoogleNotConnected } from '@/lib/google';
import { addDays, nyParts } from '@/lib/business-days';
import { belongsOnCalendar, buildCalendarEvent, CALENDAR_STAGES, calendarEventId, type CalendarLead } from '@/lib/catering-calendar';
import { brand } from '@/lib/site-data';

// SERVER-ONLY. Keeps the catering@ Google Calendar in step with the orders.
//
// Called right after staff change an order (stage, date, time, guests, store,
// customer details) and every 30 minutes by the catering cron, which retries
// failures and catches anything changed outside the admin pages. A Google
// problem never blocks the change in the tool: the error is saved on the order
// and shown there.

const SELECT =
  'id, stage, not_verified, location, event_date, event_time, guest_count, event_type, utensils_needed, updated_at, calendar_event_id, calendar_synced_at, calendar_error, customer:catering_customers(full_name, email, phone, company)';

type Row = CalendarLead & {
  updated_at: string;
  calendar_event_id: string | null;
  calendar_synced_at: string | null;
  calendar_error: string | null;
};

export type SyncOutcome = 'added' | 'updated' | 'removed' | 'skipped' | 'failed' | 'not_connected';

const orderUrl = (id: string) => `${brand.domain}/admin/catering/${id}`;

/** From yesterday on. Older orders are only kept up to date if they are already
 *  on the calendar, so closing out old orders doesn't fill it with past events. */
const calendarFrom = () => addDays(nyParts(new Date()).ymd, -1);

async function syncRow(db: SupabaseClient, lead: Row, from = calendarFrom()): Promise<SyncOutcome> {
  const id = calendarEventId(lead.id);
  const record = (fields: Record<string, unknown>) =>
    db.from('catering_leads').update({ calendar_synced_at: new Date().toISOString(), ...fields }).eq('id', lead.id);

  try {
    const wanted = belongsOnCalendar(lead) && (Boolean(lead.calendar_event_id) || (lead.event_date ?? '') >= from);
    if (!wanted) {
      if (!lead.calendar_event_id) {
        if (lead.calendar_error) await record({ calendar_error: null });
        return 'skipped';
      }
      const res = await calendarRequest('DELETE', `/${id}`);
      // 404 and 410 mean it's already gone.
      if (res.status >= 300 && res.status !== 404 && res.status !== 410) throw new Error(googleMessage(res));
      await record({ calendar_event_id: null, calendar_event_url: null, calendar_error: null });
      return 'removed';
    }

    const body = buildCalendarEvent(lead, orderUrl(lead.id));
    // Update first; a PUT also brings back an event someone deleted by hand.
    let res = await calendarRequest('PUT', `/${id}`, body);
    let outcome: SyncOutcome = 'updated';
    if (res.status === 404) {
      res = await calendarRequest('POST', '', { id, ...body });
      outcome = 'added';
    }
    if (res.status >= 300) throw new Error(googleMessage(res));
    await record({
      calendar_event_id: id,
      calendar_event_url: typeof res.body?.htmlLink === 'string' ? res.body.htmlLink : null,
      calendar_error: null,
    });
    return lead.calendar_event_id ? outcome : 'added';
  } catch (e) {
    if (e instanceof GoogleNotConnected) return 'not_connected';
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await record({ calendar_error: message });
    return 'failed';
  }
}

function googleMessage(res: { status: number; body: Record<string, unknown> | null }) {
  const err = res.body?.error as { message?: string } | undefined;
  return `Google Calendar said ${res.status}${err?.message ? `: ${err.message}` : ''}`;
}

/** Syncs these orders now. Never throws. Stops after `budgetMs` so a big bulk
 *  move can't time out the page; the cron sweep picks up the rest. */
export async function syncLeadsToCalendar(leadIds: string[], budgetMs = 8_000): Promise<Record<SyncOutcome, number>> {
  const out: Record<SyncOutcome, number> = { added: 0, updated: 0, removed: 0, skipped: 0, failed: 0, not_connected: 0 };
  if (!leadIds.length) return out;
  const stopAt = Date.now() + budgetMs;
  try {
    const db = createAdminClient();
    const { data } = await db.from('catering_leads').select(SELECT).in('id', leadIds);
    for (const lead of (data ?? []) as unknown as Row[]) {
      if (Date.now() > stopAt) break;
      const r = await syncRow(db, lead);
      out[r]++;
      if (r === 'not_connected') break;
    }
  } catch (e) {
    console.error('calendar sync:', e);
  }
  return out;
}

/** All of a customer's orders, after their name or phone changed. */
export async function syncCustomerToCalendar(customerId: string) {
  try {
    const { data } = await createAdminClient()
      .from('catering_leads')
      .select('id')
      .eq('customer_id', customerId)
      .or(`stage.in.(${CALENDAR_STAGES.join(',')}),calendar_event_id.not.is.null`);
    return syncLeadsToCalendar((data ?? []).map((l) => l.id as string));
  } catch (e) {
    console.error('calendar sync:', e);
  }
}

/** Removes the events of orders that are about to be deleted. */
export async function removeFromCalendar(leadIds: string[]) {
  for (const leadId of leadIds) {
    try {
      await calendarRequest('DELETE', `/${calendarEventId(leadId)}`);
    } catch {
      // Not connected, or already gone.
    }
  }
}

/** The cron sweep and the "Sync now" button: every order from yesterday on that
 *  should be on the calendar but isn't, changed since its last sync, or failed
 *  last time. A sync updates the row too, so a change has to be more than a few
 *  seconds after the sync to count. */
export async function sweepCalendar(db: SupabaseClient = createAdminClient(), limit = 100, budgetMs = 20_000) {
  const from = calendarFrom();
  const stopAt = Date.now() + budgetMs;
  const { data, error } = await db
    .from('catering_leads')
    .select(SELECT)
    .gte('event_date', from)
    .or(`stage.in.(${CALENDAR_STAGES.join(',')}),calendar_event_id.not.is.null`)
    .order('event_date')
    .limit(500);
  if (error) return { error: error.message };

  const due = ((data ?? []) as unknown as Row[]).filter((l) => {
    if (l.calendar_error) return true;
    if (!l.calendar_synced_at) return belongsOnCalendar(l) || Boolean(l.calendar_event_id);
    return Date.parse(l.updated_at) - Date.parse(l.calendar_synced_at) > 5_000;
  });
  const out: Record<SyncOutcome, number> = { added: 0, updated: 0, removed: 0, skipped: 0, failed: 0, not_connected: 0 };
  let done = 0;
  for (const lead of due.slice(0, limit)) {
    if (Date.now() > stopAt) break;
    done++;
    const r = await syncRow(db, lead, from);
    out[r]++;
    if (r === 'not_connected') break;
  }
  return { ...out, pending: Math.max(0, due.length - done) };
}
