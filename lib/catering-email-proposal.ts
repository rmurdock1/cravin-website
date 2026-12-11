import { isYmd } from '@/lib/business-days';
import { EVENT_TYPES, isEventType, locationSlug, STAGES } from '@/lib/catering';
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

/** Stage changes an email may suggest. New and Spam are staff's call on the order page. */
export const SUGGESTED_STAGES = ['contacted', 'quoted', 'confirmed', 'completed', 'lost'] as const;
export type SuggestedStage = (typeof SUGGESTED_STAGES)[number];

/** The usual path of an order. An email only ever moves an order forward along it. */
export const STAGE_PATH = ['new', 'contacted', 'quoted', 'confirmed', 'completed'] as const;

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
  /** Why the stage should change, in a few words, for the order timeline. */
  stage_reason: string | null;
  /** The total Cravin quoted in this email, in dollars, when it states one. */
  quote_amount: number | null;
  note: string | null;
  /** Attachments that are an invoice, quote, receipt or order form for this
   *  customer. Saved to the customer's Invoices (lib/catering-email-documents.ts).
   *  Missing on proposals made before this was added. */
  documents?: EmailDocument[];
}

export const EMAIL_DOC_KINDS = ['invoice', 'order_form', 'receipt', 'event_sign', 'other'] as const;
export interface EmailDocument {
  file_name: string;
  kind: (typeof EMAIL_DOC_KINDS)[number];
}

const nullableString = (description: string) => ({ type: ['string', 'null'], description });
/** A free-text field where an empty string means "nothing". Claude's structured
 *  output allows at most 16 nullable (union-typed) fields per schema, so plain
 *  notes use this instead; cleanProposal turns "" into null. */
const optionalText = (description: string) => ({ type: 'string', description: `${description}. Empty string if none.` });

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
    match_confidence: { type: 'string', enum: ['high', 'medium', 'low', 'none'], description: 'How sure the order match is; "none" when lead_ref is null' },
    match_reason: optionalText('Why that order, in a few words (for example "same email and event date")'),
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
      description:
        'Where this email puts the order. "contacted": Cravin staff wrote to the customer about it (an email sent by Cravin, or a customer reply quoting one). "quoted": Cravin sent a price, quote or invoice for it. "confirmed": the customer clearly books, approves the quote or invoice, or pays. "completed": the event has happened (for example a thank-you after it). "lost": the customer clearly cancels. Otherwise null.',
    },
    stage_reason: optionalText('If stage is set: what in the email shows it, a few plain words, for example "Golda sent the menu and price list"'),
    quote_amount: {
      type: ['number', 'null'],
      description: 'If Cravin states a total price for the order in this email, that total in US dollars (with tax if stated). Otherwise null.',
    },
    note: optionalText('Anything else staff should know for the order (menu choices, dietary needs, delivery address, payment), short'),
    documents: {
      type: 'array',
      description:
        'Attachments of this email that are an invoice or quote ("invoice"), a filled-in catering order form ("order_form") or a payment receipt ("receipt") for this customer\'s catering, a table sign or banner Cravin made for the customer\'s event ("event_sign"), or the customer\'s tax-exempt certificate ("other"). File names exactly as listed under Attachments. Empty when there are none; never logos, menus, flyers or photos of food.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          file_name: { type: 'string' },
          kind: { type: 'string', enum: [...EMAIL_DOC_KINDS] },
        },
        required: ['file_name', 'kind'],
      },
    },
  },
  required: ['documents', 'about_catering', 'kind', 'summary', 'customer', 'lead_ref', 'match_confidence', 'match_reason', 'changes', 'stage', 'stage_reason', 'quote_amount', 'note'],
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
  const quote =
    typeof raw.quote_amount === 'number' && Number.isFinite(raw.quote_amount) && raw.quote_amount > 0 && raw.quote_amount < 1_000_000
      ? Math.round(raw.quote_amount * 100) / 100
      : null;
  let stage = SUGGESTED_STAGES.includes(raw.stage as SuggestedStage) ? (raw.stage as SuggestedStage) : null;
  // Quoted needs an amount; without one the most an email shows is that staff were in touch.
  if (stage === 'quoted' && quote === null) stage = 'contacted';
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
    stage,
    stage_reason: stage ? text(raw.stage_reason, 200) : null,
    quote_amount: quote,
    note: text(raw.note, 1000),
    documents: cleanDocuments(raw.documents),
  };
}

/** Claude's document list, checked: known kinds, one entry per file, at most 5. */
export function cleanDocuments(raw: unknown): EmailDocument[] {
  if (!Array.isArray(raw)) return [];
  const out: EmailDocument[] = [];
  for (const d of raw as Record<string, unknown>[]) {
    const name = typeof d?.file_name === 'string' ? d.file_name.trim().slice(0, 200) : '';
    const kind = EMAIL_DOC_KINDS.find((k) => k === d?.kind);
    if (name && kind && !out.some((o) => o.file_name === name)) out.push({ file_name: name, kind });
  }
  return out.slice(0, 5);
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
  /** The stage the order was moved to automatically, and from. */
  stage?: { from: string; to: string };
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
  const filled = parts.length ? `Filled in automatically: ${parts.join('; ')}.` : null;
  const moved = a.stage ? `Moved the order from ${stageLabel(a.stage.from)} to ${stageLabel(a.stage.to)} automatically.` : null;
  return [moved, filled].filter(Boolean).join(' ') || null;
}

const stageLabel = (v: string) => STAGES.find((s) => s.value === v)?.label ?? v;

export type StagePlan =
  | { action: 'move'; to: SuggestedStage; quoted_cents: number | null }
  | { action: 'review'; reason: string }
  | { action: 'none' };

/** Whether an email may move its order's stage without staff. Only forward
 *  along New, Contacted, Quoted, Confirmed, Completed, only for an order Claude
 *  is sure about, and never to Lost: a cancellation is always staff's call. */
export function planStageMove(
  p: Pick<EmailProposal, 'stage' | 'quote_amount' | 'match_confidence'>,
  order: { stage: string; event_date: string | null; not_verified?: boolean | null } | null,
  today: string
): StagePlan {
  if (!p.stage || !order) return { action: 'none' };
  if (p.stage === 'lost') return order.stage === 'lost' ? { action: 'none' } : { action: 'review', reason: 'Looks cancelled' };
  const from = STAGE_PATH.indexOf(order.stage as (typeof STAGE_PATH)[number]);
  const to = STAGE_PATH.indexOf(p.stage);
  if (from < 0) return { action: 'review', reason: `The order is ${stageLabel(order.stage)}` };
  if (to <= from) return { action: 'none' }; // already there or further along
  if (p.match_confidence !== 'high') return { action: 'review', reason: 'Not sure which order' };
  if (order.not_verified) return { action: 'review', reason: 'The order is not checked yet' };
  if (p.stage === 'completed' && !(order.event_date && order.event_date < today)) {
    return { action: 'review', reason: 'The event date has not passed' };
  }
  return { action: 'move', to: p.stage, quoted_cents: p.quote_amount !== null ? Math.round(p.quote_amount * 100) : null };
}
