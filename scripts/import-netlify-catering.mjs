// One-time, re-runnable import: catering requests submitted to Netlify Forms
// (catering-order and catering-inquiry) before the forms started saving to
// Supabase (migration 0010). Each submission becomes a catering lead in stage
// `new`, so staff can set its real outcome on the board.
//
// Run after applying migration 0010:
//   NETLIFY_AUTH_TOKEN=… NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//     node scripts/import-netlify-catering.mjs            # add --dry-run to preview
//
// Safe to re-run: submissions already imported are skipped (netlify_submission_id
// is unique), and so is any submission that also reached Supabase directly (same
// email within 10 minutes), since once deployed the forms post to both. Test
// entries (name starting with "TEST-") are skipped, and so is any exact name
// given with --skip-name (repeatable), for older tests that used other names:
//   node --env-file=.env.local scripts/import-netlify-catering.mjs --skip-name "Test" --skip-name "Rashard"
//
// Imported carts keep the prices the customer saw at the time (parsed from the
// Netlify text), not today's prices.

import { createClient } from '@supabase/supabase-js';

const SITE_ID = '1a9c869c-9e68-41b9-bae7-1f26c07be1db'; // Netlify site cravinjc
const FORMS = { 'catering-order': 'web_build_order', 'catering-inquiry': 'web_quick_inquiry' };
const LOCATIONS = { ossining: 'ossining', 'white plains': 'white-plains', 'mount vernon': 'mount-vernon' };
const EVENT_TYPES = ['corporate', 'wedding', 'birthday', 'memorial', 'holiday', 'other'];
const DRY_RUN = process.argv.includes('--dry-run');
const SKIP_NAMES = new Set(
  process.argv.flatMap((a, i, all) => (a === '--skip-name' && all[i + 1] ? [all[i + 1].trim().toLowerCase()] : []))
);

const { NETLIFY_AUTH_TOKEN, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!NETLIFY_AUTH_TOKEN || !NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Set NETLIFY_AUTH_TOKEN, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const netlify = (path) =>
  fetch(`https://api.netlify.com/api/v1${path}`, { headers: { Authorization: `Bearer ${NETLIFY_AUTH_TOKEN}` } }).then(
    async (res) => {
      if (!res.ok) throw new Error(`Netlify API ${res.status}: ${await res.text()}`);
      return res.json();
    }
  );

const clean = (v, max) => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  return s || null;
};
const toCents = (s) => {
  const n = parseFloat(String(s ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const slugify = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function normalizePhone(v) {
  const raw = (v ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return raw.slice(0, 40);
}

/** Parses the cart text the form sends to Netlify:
 *    "2x Jerk Chicken (Full Pan) - $350"  /  "---"  /  "Estimated Total: $699" */
function parseCart(text) {
  if (!text) return { lines: null, total: null };
  const lines = [];
  let total = null;
  for (const row of String(text).split('\n')) {
    const t = row.trim();
    const totalMatch = t.match(/^Estimated Total:\s*(.+)$/i);
    if (totalMatch) {
      total = toCents(totalMatch[1]);
      continue;
    }
    const m = t.match(/^(\d+)x\s+(.+?)(?:\s+\((Half|Full) Pan\))?\s+-\s+(\$[\d,.]+)$/i);
    if (!m) continue;
    const qty = Number(m[1]);
    const size = m[3] ? m[3].toLowerCase() : 'single';
    const lineTotal = toCents(m[4]);
    lines.push({
      id: slugify(m[2]),
      name: m[2],
      size,
      qty,
      price_cents: lineTotal !== null && qty > 0 ? Math.round(lineTotal / qty) : 0,
    });
  }
  if (total === null && lines.length) total = lines.reduce((s, l) => s + l.price_cents * l.qty, 0);
  return { lines: lines.length ? lines : null, total };
}

async function findOrCreateCustomer({ fullName, email, phone, company }) {
  const { data: existing } = await supabase
    .from('catering_customers')
    .select('id, phone, company')
    .eq('email', email)
    .maybeSingle();
  if (existing) {
    const fill = {};
    if (!existing.phone && phone) fill.phone = phone;
    if (!existing.company && company) fill.company = company;
    if (Object.keys(fill).length) await supabase.from('catering_customers').update(fill).eq('id', existing.id);
    return existing.id;
  }
  const { data, error } = await supabase
    .from('catering_customers')
    .insert({ full_name: fullName, email, phone, company })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

// Fail fast on a bad URL or key. Otherwise every lookup below returns nothing and
// every submission looks new, so a real run would duplicate leads already saved.
{
  const { error } = await supabase.from('catering_leads').select('id', { count: 'exact', head: true });
  if (error) {
    console.error(`Could not reach Supabase: ${error.message}`);
    console.error('Check NEXT_PUBLIC_SUPABASE_URL (just https://<project>.supabase.co, no /rest/v1) and SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }
}

const forms = (await netlify(`/sites/${SITE_ID}/forms`)).filter((f) => FORMS[f.name]);
let imported = 0;
let skipped = 0;

for (const form of forms) {
  const submissions = [];
  for (let page = 1; ; page++) {
    const batch = await netlify(`/forms/${form.id}/submissions?per_page=100&page=${page}`);
    submissions.push(...batch);
    if (batch.length < 100) break;
  }
  console.log(`${form.name}: ${submissions.length} submission(s).`);

  // Oldest first, so the timeline and customer records build up in order.
  submissions.sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const s of submissions) {
    const d = s.data ?? {};
    const fullName = clean(d.full_name ?? d.name, 200);
    const email = clean(d.email, 254)?.toLowerCase() ?? null;
    if (!fullName || !email) {
      console.warn(`- ${s.id}: missing name or email, skipped`);
      skipped++;
      continue;
    }
    if (/^test-/i.test(fullName)) {
      skipped++;
      continue;
    }
    if (SKIP_NAMES.has(fullName.toLowerCase())) {
      console.log(`skipped by name: ${fullName} · ${form.name} · ${s.created_at.slice(0, 10)}`);
      skipped++;
      continue;
    }

    const { data: already } = await supabase
      .from('catering_leads')
      .select('id')
      .eq('netlify_submission_id', s.id)
      .maybeSingle();
    if (already) {
      skipped++;
      continue;
    }
    const t = new Date(s.created_at).getTime();
    const { data: customer } = await supabase.from('catering_customers').select('id').eq('email', email).maybeSingle();
    if (customer) {
      const { data: direct } = await supabase
        .from('catering_leads')
        .select('id')
        .eq('customer_id', customer.id)
        .is('netlify_submission_id', null)
        .gte('created_at', new Date(t - 10 * 60_000).toISOString())
        .lte('created_at', new Date(t + 10 * 60_000).toISOString())
        .limit(1);
      if (direct?.length) {
        // Same request already saved by the website: just link it, so a re-run skips it fast.
        if (!DRY_RUN) await supabase.from('catering_leads').update({ netlify_submission_id: s.id }).eq('id', direct[0].id);
        skipped++;
        continue;
      }
    }

    const source = FORMS[form.name];
    const cart = source === 'web_build_order' ? parseCart(d.cart_items) : { lines: null, total: null };
    const eventDate = clean(d.event_date, 10);
    const guests = parseInt(clean(d.guest_count, 10) ?? '', 10);
    const eventType = clean(d.event_type, 40);
    const utensils = clean(d.utensils_needed, 5);
    const summary = `${fullName} · ${form.name} · ${s.created_at.slice(0, 10)}${cart.total ? ` · $${cart.total / 100}` : ''}`;

    if (DRY_RUN) {
      console.log(`would import: ${summary}`);
      imported++;
      continue;
    }

    try {
      const customerId = await findOrCreateCustomer({
        fullName,
        email,
        phone: normalizePhone(d.phone),
        company: clean(d.company, 200),
      });
      const { data: lead, error } = await supabase
        .from('catering_leads')
        .insert({
          customer_id: customerId,
          location: LOCATIONS[(clean(d.location, 60) ?? '').toLowerCase()] ?? null,
          source,
          event_date: eventDate && /^\d{4}-\d{2}-\d{2}$/.test(eventDate) ? eventDate : null,
          guest_count: Number.isInteger(guests) && guests >= 1 ? guests : null,
          event_type: EVENT_TYPES.includes(eventType) ? eventType : null,
          utensils_needed: utensils === 'yes' ? true : utensils === 'no' ? false : null,
          message: clean(source === 'web_build_order' ? d.notes : d.message, 5000),
          cart: cart.lines,
          cart_total_cents: cart.total,
          netlify_submission_id: s.id,
          created_at: s.created_at,
        })
        .select('id')
        .single();
      if (error) throw new Error(error.message);
      await supabase.from('catering_lead_events').insert({
        lead_id: lead.id,
        type: 'created',
        to_stage: 'new',
        body: 'Imported from Netlify Forms',
        metadata: { netlify_submission_id: s.id },
        created_at: s.created_at,
      });
      console.log(`+ ${summary}`);
      imported++;
    } catch (err) {
      console.error(`- ${fullName}: import failed, ${err.message}`);
      skipped++;
    }
  }
}

console.log(`Done${DRY_RUN ? ' (dry run)' : ''}: ${imported} ${DRY_RUN ? 'to import' : 'imported'}, ${skipped} skipped.`);
