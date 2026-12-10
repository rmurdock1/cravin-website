import type { SupabaseClient } from '@supabase/supabase-js';

// Customer matching for catering leads. A lead attaches to an existing customer
// by lowercased email first. Phone is only used to match a customer who has no
// email on file (phone-in or walk-in leads), because an office line is often
// shared by different people who each have their own email.

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(v: string | null | undefined): string | null {
  const s = (v ?? '').trim().toLowerCase();
  return s && EMAIL_RE.test(s) && s.length <= 254 ? s : null;
}

/** US numbers to E.164 (+1XXXXXXXXXX). Numbers already in +E.164 form are kept.
 *  Anything else returns null. */
export function normalizePhone(v: string | null | undefined): string | null {
  const raw = (v ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (raw.startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}

/** "+19145550100" as people read it: "(914) 555-0100". Other numbers are kept as given. */
export function formatPhone(p: string): string {
  const d = p.replace(/\D/g, '');
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : p;
}

export interface CustomerInput {
  full_name: string;
  email: string | null;
  phone: string | null; // as typed; normalized here
  company: string | null;
}

interface CustomerRow {
  id: string;
  email: string | null;
  phone: string | null;
  company: string | null;
}

/** Which existing customer a new contact belongs to, from candidates found by
 *  email and by phone. Pure so it can be unit tested. */
export function pickCustomer(
  input: { email: string | null; phone: string | null },
  byEmail: CustomerRow | null,
  byPhone: CustomerRow[]
): CustomerRow | null {
  if (input.email && byEmail) return byEmail;
  if (!input.phone) return null;
  // With an email in hand, only adopt a phone match that has no email of its own.
  // Without one (a phone-in lead), any customer on that number is the match.
  return byPhone.find((c) => !input.email || !c.email) ?? null;
}

/** Find the matching customer or create one. Fills blanks (phone, company,
 *  email) on an existing customer but never overwrites what staff entered.
 *  Works with the service-role client and with a staff session client. */
export async function findOrCreateCustomer(
  db: SupabaseClient,
  raw: CustomerInput
): Promise<{ id: string; created: boolean } | { error: string }> {
  const email = normalizeEmail(raw.email);
  const phone = normalizePhone(raw.phone) ?? (raw.phone?.trim().slice(0, 40) || null);
  const e164 = normalizePhone(raw.phone);

  const [emailRes, phoneRes] = await Promise.all([
    email
      ? db.from('catering_customers').select('id, email, phone, company').eq('email', email).maybeSingle()
      : Promise.resolve({ data: null }),
    e164
      ? db.from('catering_customers').select('id, email, phone, company').eq('phone', e164).limit(5)
      : Promise.resolve({ data: [] }),
  ]);

  const match = pickCustomer(
    { email, phone: e164 },
    (emailRes.data as CustomerRow | null) ?? null,
    (phoneRes.data as CustomerRow[] | null) ?? []
  );

  if (match) {
    const fill: Record<string, string> = {};
    if (!match.phone && phone) fill.phone = phone;
    if (!match.company && raw.company) fill.company = raw.company;
    if (!match.email && email) fill.email = email;
    if (Object.keys(fill).length) await db.from('catering_customers').update(fill).eq('id', match.id);
    return { id: match.id, created: false };
  }

  const { data, error } = await db
    .from('catering_customers')
    .insert({ full_name: raw.full_name, email, phone, company: raw.company })
    .select('id')
    .single();
  if (data) return { id: data.id, created: true };

  // Two submissions with the same email raced: the other one won the unique index.
  if (error?.code === '23505' && email) {
    const { data: again } = await db.from('catering_customers').select('id').eq('email', email).maybeSingle();
    if (again) return { id: again.id, created: false };
  }
  return { error: error?.message ?? 'Could not save the customer.' };
}
