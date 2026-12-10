import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { priceCart, dollarsToCents } from '@/lib/catering-pricing';
import { findOrCreateCustomer, normalizeEmail } from '@/lib/catering-customers';
import { formTime, isEventType, locationSlug, splitEventAt } from '@/lib/catering';
import { isYmd } from '@/lib/business-days';
import { notifyNewLead } from '@/lib/catering-notify';
import { syncLeadsToCalendar } from '@/lib/catering-calendar-sync';

// Receives catering requests from both /catering forms and saves them as leads
// for the admin board. The form ALSO posts the same data to Netlify Forms (see
// submitCateringRequest), so the email notification keeps working and a request
// is never lost if this route fails.
//
// Writes use the service role because anon has no table access (migration 0010).
// Everything in the request is untrusted: lengths are capped, enum-like fields
// whitelisted, and the cart is re-priced from lib/catering-data.ts.

const fail = (status: number, message: string) =>
  NextResponse.json({ ok: false, message }, { status });

const ATTRIBUTION_KEYS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'landing_page',
];

/** Keep only known attribution keys, as short strings. */
function parseAttribution(raw: string | null): Record<string, string> | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw.slice(0, 4000));
    if (!obj || typeof obj !== 'object') return null;
    const out: Record<string, string> = {};
    for (const k of ATTRIBUTION_KEYS) {
      const v = (obj as Record<string, unknown>)[k];
      if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, 200);
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  let fd: FormData;
  try {
    fd = await request.formData();
  } catch {
    return fail(400, 'Invalid form submission.');
  }

  // Honeypot: people never see the "website" field. Report success so bots
  // don't retry, but store nothing.
  if (String(fd.get('website') ?? '').trim()) return NextResponse.json({ ok: true });

  const text = (key: string, max: number) => {
    const v = String(fd.get(key) ?? '').trim().slice(0, max);
    return v.length ? v : null;
  };

  const formName = text('form-name', 40);
  const source =
    formName === 'catering-order' ? 'web_build_order' : formName === 'catering-inquiry' ? 'web_quick_inquiry' : null;
  if (!source) return fail(400, 'Unknown form.');

  const fullName = text('full_name', 200);
  const email = normalizeEmail(text('email', 254));
  if (!fullName || !email) return fail(400, 'Name and a valid email are required.');

  const admin = createAdminClient();

  // Throttle floods before storing anything, without keeping IP addresses: at
  // most 5 requests per email per hour, and a site-wide ceiling per 10 minutes.
  // The Netlify copy still goes through, so a real customer who trips this is
  // not lost.
  const since = (ms: number) => new Date(Date.now() - ms).toISOString();
  const [{ data: known }, siteWide] = await Promise.all([
    admin.from('catering_customers').select('id').eq('email', email).maybeSingle(),
    admin
      .from('catering_leads')
      .select('id', { count: 'exact', head: true })
      .in('source', ['web_build_order', 'web_quick_inquiry'])
      .gte('created_at', since(10 * 60 * 1000)),
  ]);
  if ((siteWide.count ?? 0) >= 30) return fail(429, 'Too many requests right now. Please try again later.');
  if (known) {
    const { count } = await admin
      .from('catering_leads')
      .select('id', { count: 'exact', head: true })
      .eq('customer_id', known.id)
      .gte('created_at', since(60 * 60 * 1000));
    if ((count ?? 0) >= 5) return fail(429, 'Too many requests right now. Please try again later.');
  }

  // Cart (Build Your Order only): re-price from our own price list.
  let cart = null;
  let cartTotal: number | null = null;
  let browserTotal: number | null = null;
  let mismatch = false;
  if (source === 'web_build_order') {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text('cart_json', 20000) ?? 'null');
    } catch {
      parsed = null;
    }
    const priced = priceCart(parsed);
    if (priced.lines.length) {
      cart = priced.lines;
      cartTotal = priced.total_cents;
    }
    const shown = dollarsToCents(text('lead_value', 20));
    if (shown !== null && shown !== (cartTotal ?? 0)) {
      browserTotal = shown;
      mismatch = true;
    }
    if (priced.rejected > 0) mismatch = true;
  }

  // One optional "date and time" box ("2026-12-09T13:30"). Pages cached from
  // before it still send event_date and event_time separately.
  const when = splitEventAt(text('event_at', 40));
  const eventDate = when.date ?? text('event_date', 10);
  const eventTime = when.time ?? formTime(text('event_time', 40));
  const guestsRaw = parseInt(text('guest_count', 10) ?? '', 10);
  const eventType = text('event_type', 40);
  const utensils = text('utensils_needed', 5);
  const message = source === 'web_build_order' ? text('notes', 5000) : text('message', 5000);

  const customer = await findOrCreateCustomer(admin, {
    full_name: fullName,
    email,
    phone: text('phone', 40),
    company: text('company', 200),
  });
  if ('error' in customer) {
    console.error('catering lead: customer save failed:', customer.error);
    return fail(500, 'Could not save the request.');
  }

  const { data: lead, error } = await admin
    .from('catering_leads')
    .insert({
      customer_id: customer.id,
      location: locationSlug(text('location', 60)),
      source,
      event_date: eventDate && isYmd(eventDate) ? eventDate : null,
      event_time: eventTime,
      guest_count: Number.isInteger(guestsRaw) && guestsRaw >= 1 && guestsRaw <= 100000 ? guestsRaw : null,
      event_type: eventType && isEventType(eventType) ? eventType : null,
      utensils_needed: utensils === 'yes' ? true : utensils === 'no' ? false : null,
      message,
      cart,
      cart_total_cents: cartTotal,
      browser_total_cents: browserTotal,
      price_mismatch: mismatch,
      attribution: parseAttribution(text('attribution', 4000)),
    })
    .select('id')
    .single();

  if (error || !lead) {
    console.error('catering lead: insert failed:', error?.message);
    return fail(500, 'Could not save the request.');
  }

  await admin.from('catering_lead_events').insert({
    lead_id: lead.id,
    type: 'created',
    to_stage: 'new',
    body: source === 'web_build_order' ? 'Submitted Build Your Order on the website' : 'Submitted Quick Inquiry on the website',
    metadata: mismatch ? { price_mismatch: true, browser_total_cents: browserTotal } : null,
  });

  // Customer auto-reply and staff alert (Phase 2). Awaited so the function isn't
  // frozen mid-send; it never throws, and the half-hourly job retries failures.
  await notifyNewLead(admin, lead.id);
  // Put the request on the catering calendar. Never throws; the cron retries a failure.
  await syncLeadsToCalendar([lead.id], 4_000);

  return NextResponse.json({ ok: true });
}
