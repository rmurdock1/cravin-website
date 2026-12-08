import { isYmd } from '@/lib/business-days';
import { EVENT_TYPES, isEventType, locationSlug } from '@/lib/catering';
import { normalizeEmail, normalizePhone } from '@/lib/catering-customers';
import { locations } from '@/lib/site-data';

// What Claude suggests for one catering email, and the checks that turn its raw
// answer into something staff can apply. Pure, so it can be tested; the Claude
// call is in lib/catering-email-ai.ts.

export const EMAIL_KINDS = [
  { value: 'new_request', label: 'New request' },
  { value: 'order_update', label: 'Change to an order' },
  { value: 'confirmation', label: 'Confirms the order' },
  { value: 'cancellation', label: 'Cancels the order' },
  { value: 'payment', label: 'Payment or invoice' },
  { value: 'question', label: 'Question' },
  { value: 'other', label: 'Other' },
] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number]['value'];

/** Stage changes an email may suggest. Anything else is staff's call on the order page. */
export const SUGGESTED_STAGES = ['confirmed', 'lost'] as const;
export type SuggestedStage = (typeof SUGGESTED_STAGES)[number];

export interface OrderChanges {
  event_date: string | null;
  event_time: string | null;
  guest_count: number | null;
  location: string | null;
  event_type: string | null;
  utensils_needed: boolean | null;
}
export const CHANGE_FIELDS: { key: keyof OrderChanges; label: string }[] = [
  { key: 'event_date', label: 'Event date' },
  { key: 'event_time', label: 'Time' },
  { key: 'guest_count', label: 'Guests' },
  { key: 'location', label: 'Store' },
  { key: 'event_type', label: 'Event type' },
  { key: 'utensils_needed', label: 'Utensils' },
];

export interface EmailProposal {
  about_catering: boolean;
  kind: EmailKind;
  summary: string;
  customer: { full_name: string | null; email: string | null; phone: string | null; company: string | null };
  /** The candidate order Claude picked (its short ref such as "O3"), or null for a new order. */
  lead_ref: string | null;
  match_confidence: 'high' | 'medium' | 'low' | null;
  match_reason: string | null;
  changes: OrderChanges;
  stage: SuggestedStage | null;
  note: string | null;
}

const nullableString = (description: string) => ({ type: ['string', 'null'], description });

/** JSON schema for Claude's structured output. Mirrors EmailProposal. */
export const PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    about_catering: {
      type: 'boolean',
      description: 'True only if the email is about a Cravin catering order or request (asking, changing, confirming, cancelling or paying).',
    },
    kind: { type: 'string', enum: EMAIL_KINDS.map((k) => k.value) },
    summary: { type: 'string', description: 'One plain sentence for staff: who wants what. No em dashes.' },
    customer: {
      type: 'object',
      additionalProperties: false,
      properties: {
        full_name: nullableString("The customer's name"),
        email: nullableString("The customer's email address"),
        phone: nullableString("The customer's phone number"),
        company: nullableString('Company or organization, if any'),
      },
      required: ['full_name', 'email', 'phone', 'company'],
    },
    lead_ref: nullableString('Ref of the existing order this email is about (for example "O3"), or null if none fits'),
    match_confidence: { anyOf: [{ type: 'string', enum: ['high', 'medium', 'low'] }, { type: 'null' }] },
    match_reason: nullableString('Why that order, in a few words (for example "same email and event date")'),
    changes: {
      type: 'object',
      additionalProperties: false,
      description: 'Only details the email itself states. Null for anything not stated.',
      properties: {
        event_date: nullableString('Event date as YYYY-MM-DD'),
        event_time: nullableString('Event or delivery time as written, for example "12:30 PM" or "11-1pm"'),
        guest_count: { type: ['integer', 'null'], description: 'Number of guests' },
        location: {
          anyOf: [{ type: 'string', enum: locations.map((l) => l.id) }, { type: 'null' }],
          description: 'Which Cravin store, only if named',
        },
        event_type: { anyOf: [{ type: 'string', enum: EVENT_TYPES.map((e) => e.value) }, { type: 'null' }] },
        utensils_needed: { type: ['boolean', 'null'], description: 'Whether they want plates, cutlery and napkins' },
      },
      required: ['event_date', 'event_time', 'guest_count', 'location', 'event_type', 'utensils_needed'],
    },
    stage: {
      anyOf: [{ type: 'string', enum: [...SUGGESTED_STAGES] }, { type: 'null' }],
      description: '"confirmed" only if the customer clearly books; "lost" only if they clearly cancel. Otherwise null.',
    },
    note: nullableString('Anything else staff should know for the order (menu choices, dietary needs, delivery address, payment), short'),
  },
  required: ['about_catering', 'kind', 'summary', 'customer', 'lead_ref', 'match_confidence', 'match_reason', 'changes', 'stage', 'note'],
};

const text = (v: unknown, max: number) => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s*\u2014\s*/g, ', ').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
};

/** Checks Claude's raw answer field by field. Anything invalid becomes null, and
 *  an order ref that wasn't offered is dropped. */
export function cleanProposal(raw: Record<string, unknown>, offeredRefs: Set<string>): EmailProposal {
  const c = (raw.customer ?? {}) as Record<string, unknown>;
  const ch = (raw.changes ?? {}) as Record<string, unknown>;
  const kind = EMAIL_KINDS.some((k) => k.value === raw.kind) ? (raw.kind as EmailKind) : 'other';
  const ref = typeof raw.lead_ref === 'string' && offeredRefs.has(raw.lead_ref.trim()) ? raw.lead_ref.trim() : null;
  const date = text(ch.event_date, 10);
  const guests = typeof ch.guest_count === 'number' && Number.isInteger(ch.guest_count) && ch.guest_count >= 1 && ch.guest_count <= 100000
    ? ch.guest_count
    : null;
  const type = text(ch.event_type, 40);
  const conf = raw.match_confidence;
  return {
    about_catering: raw.about_catering === true,
    kind,
    summary: text(raw.summary, 400) ?? 'No summary.',
    customer: {
      full_name: text(c.full_name, 200),
      email: normalizeEmail(text(c.email, 254)),
      phone: text(c.phone, 40),
      company: text(c.company, 200),
    },
    lead_ref: ref,
    match_confidence: ref && (conf === 'high' || conf === 'medium' || conf === 'low') ? conf : null,
    match_reason: ref ? text(raw.match_reason, 200) : null,
    changes: {
      event_date: date && isYmd(date) ? date : null,
      event_time: text(ch.event_time, 40),
      guest_count: guests,
      location: locationSlug(text(ch.location, 60)),
      event_type: type && isEventType(type) ? type : null,
      utensils_needed: typeof ch.utensils_needed === 'boolean' ? ch.utensils_needed : null,
    },
    stage: SUGGESTED_STAGES.includes(raw.stage as SuggestedStage) ? (raw.stage as SuggestedStage) : null,
    note: text(raw.note, 1000),
  };
}

/** The changes that differ from what the order already has. */
export function changedFields(
  changes: OrderChanges,
  current: Partial<Record<keyof OrderChanges, unknown>> | null
): (keyof OrderChanges)[] {
  return CHANGE_FIELDS.map((f) => f.key).filter(
    (k) => changes[k] !== null && (!current || (current[k] ?? null) !== changes[k])
  );
}

// ---------- The sweep of older mail (lib/catering-email-autofill.ts) ----------

export type OrderFillCurrent = Partial<Record<keyof OrderChanges, unknown>> & { stage?: string };

export type OrderPlan =
  | { action: 'fill'; fields: Partial<OrderChanges> }
  | { action: 'create' }
  | { action: 'review'; reason: string };

/** What the sweep may do with an order. `current` is the order Claude picked
 *  (null when it picked none); `sameDateOrder` is true when the customer already
 *  has an order on the email's event date. */
export function planOrderFill(
  p: EmailProposal,
  current: OrderFillCurrent | null,
  opts: { today: string; customerKnown: boolean; sameDateOrder: boolean }
): OrderPlan {
  if (!p.about_catering) return { action: 'review', reason: 'Not about catering' };

  if (current) {
    if (p.match_confidence !== 'high') return { action: 'review', reason: 'Not sure which order' };
    const fields: Partial<OrderChanges> = {};
    for (const { key } of CHANGE_FIELDS) {
      const v = p.changes[key];
      if (v === null) continue;
      const now = current[key] ?? null;
      if (now === null) (fields as Record<string, unknown>)[key] = v;
      else if (now !== v) return { action: 'review', reason: 'Would change details on file' };
    }
    if (p.stage && p.stage !== current.stage) return { action: 'review', reason: 'Would change the stage' };
    return { action: 'fill', fields };
  }

  // No order picked: add it only when it is clearly a past, booked order.
  const booked = p.kind === 'confirmation' || p.stage === 'confirmed';
  const date = p.changes.event_date;
  if (!booked || !date || date >= opts.today) return { action: 'review', reason: 'Not a past booked order' };
  if (opts.sameDateOrder) return { action: 'review', reason: 'An order on that date is already on file' };
  if (!opts.customerKnown && (!p.customer.full_name || (!normalizeEmail(p.customer.email) && !normalizePhone(p.customer.phone)))) {
    return { action: 'review', reason: 'Not enough customer details' };
  }
  return { action: 'create' };
}

export interface AutoAppliedInfo {
  customer?: string[];
  order?: string[];
  new_order?: boolean;
  lead_id?: string;
}

/** One plain sentence for staff: what the sweep filled in on its own. */
export function describeAutoApplied(a: AutoAppliedInfo | null | undefined): string | null {
  if (!a) return null;
  const label = (k: string) => CHANGE_FIELDS.find((f) => f.key === k)?.label.toLowerCase() ?? k;
  const parts: string[] = [];
  if (a.customer?.length) parts.push(`the customer's ${a.customer.join(' and ')}`);
  if (a.new_order) parts.push('a past order');
  else if (a.order?.length) parts.push(`the order's ${a.order.map(label).join(', ')}`);
  else if (a.lead_id) parts.push('a note on the order');
  return parts.length ? `Filled in automatically: ${parts.join('; ')}.` : null;
}
