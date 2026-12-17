import { locations } from '@/lib/site-data';
import {
  businessMinutesBetween,
  closedReason,
  isShortNotice,
  nyParts,
  type Closure,
} from '@/lib/business-days';

// Shared vocabulary for the catering funnel: stages, sources, labels, and the
// badge rules the board and lead page both use.

export const STAGES = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'quoted', label: 'Quoted' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'lost', label: 'Lost' },
  { value: 'spam', label: 'Spam' },
] as const;
export type Stage = (typeof STAGES)[number]['value'];
export const isStage = (v: unknown): v is Stage => STAGES.some((s) => s.value === v);
/** Stages the board's bulk move offers. Quoted is left out because each quote needs its own amount. */
export const BULK_STAGES: Stage[] = ['contacted', 'confirmed', 'completed', 'lost', 'spam'];

export const SOURCES = [
  { value: 'web_build_order', label: 'Website: Build Your Order' },
  { value: 'web_quick_inquiry', label: 'Website: Quick Inquiry' },
  { value: 'phone', label: 'Phone call' },
  { value: 'email', label: 'Email' },
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'ezcater', label: 'EZCater' },
  { value: 'other', label: 'Other' },
] as const;
export type Source = (typeof SOURCES)[number]['value'];
/** Sources staff can pick when adding a lead by hand. */
export const MANUAL_SOURCES = SOURCES.filter((s) => !s.value.startsWith('web_'));
export const isManualSource = (v: unknown) => MANUAL_SOURCES.some((s) => s.value === v);

/** Same values the website's Event Type select sends. */
export const EVENT_TYPES = [
  { value: 'corporate', label: 'Corporate / Office Lunch' },
  { value: 'wedding', label: 'Wedding' },
  { value: 'birthday', label: 'Birthday' },
  { value: 'memorial', label: 'Memorial / Repast' },
  { value: 'holiday', label: 'Holiday Party' },
  { value: 'other', label: 'Other' },
];
export const isEventType = (v: string) => EVENT_TYPES.some((e) => e.value === v);

export const LOST_REASONS = [
  { value: 'price', label: 'Price' },
  { value: 'date_unavailable', label: 'Date unavailable' },
  { value: 'no_reply', label: 'No reply' },
  { value: 'went_elsewhere', label: 'Went elsewhere' },
  { value: 'other', label: 'Other' },
];

export const PAYMENT_STATUSES = [
  { value: 'none', label: 'Not paid' },
  { value: 'deposit', label: 'Deposit paid' },
  { value: 'paid', label: 'Paid in full' },
  { value: 'refunded', label: 'Refunded' },
];

export const NO_LOCATION_LABEL = 'No location chosen';

/** Location slug from what a form sends: the store's short name ("White Plains")
 *  or its slug. Unknown values return null. */
export function locationSlug(v: string | null | undefined): string | null {
  const s = (v ?? '').trim().toLowerCase();
  if (!s) return null;
  const loc = locations.find((l) => l.id === s || l.shortName.toLowerCase() === s);
  return loc?.id ?? null;
}

export const locationLabel = (slug: string | null) =>
  locations.find((l) => l.id === slug)?.shortName ?? NO_LOCATION_LABEL;

export const labelOf = (list: readonly { value: string; label: string }[], v: string | null) =>
  (v && list.find((o) => o.value === v)?.label) || v || '';

/** "$1,234" or "$1,234.50" */
export function formatCents(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  const d = cents / 100;
  return d.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: d % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** Lead value used everywhere: final amount, then quote, then cart total. */
export function leadValueCents(l: {
  final_cents: number | null;
  quoted_cents: number | null;
  cart_total_cents: number | null;
}): { cents: number; basis: 'final' | 'quote' | 'cart' } | null {
  if (l.final_cents !== null) return { cents: l.final_cents, basis: 'final' };
  if (l.quoted_cents !== null) return { cents: l.quoted_cents, basis: 'quote' };
  if (l.cart_total_cents) return { cents: l.cart_total_cents, basis: 'cart' };
  return null;
}

export interface CateringSettings {
  minLeadBusinessDays: number;
  responseSlaBusinessHours: number;
  /** Master switch for every catering email (migration 0011). */
  emailsEnabled: boolean;
  /** { default: [...], <location slug>: [...] }. A location's own list replaces the default. */
  alertRecipients: Record<string, string[]>;
  /** "Still needs a reply" reminders (migration 0019). Off unless the setting is
   *  a real JSON true, so they stay paused until an owner turns them back on. */
  remindersEnabled: boolean;
  /** Extra people who get the "still needs a reply" reminders. */
  reminderRecipients: string[];
  /** Google "write a review" link per location slug (used in Phase 4). */
  reviewLinks: Record<string, string>;
  replyFromName: string;
  replyTo: string;
}

export const DEFAULT_SETTINGS: CateringSettings = {
  minLeadBusinessDays: 1,
  responseSlaBusinessHours: 4,
  emailsEnabled: false,
  alertRecipients: { default: ['catering@cravinjc.com'] },
  remindersEnabled: false,
  reminderRecipients: [],
  reviewLinks: {},
  replyFromName: 'Cravin Jamaican Cuisine Catering',
  replyTo: 'catering@cravinjc.com',
};

const isEmailish = (v: unknown): v is string => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const emailList = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter(isEmailish).map((e) => e.trim().toLowerCase()))] : [];

export function parseSettings(rows: { key: string; value: unknown }[] | null): CateringSettings {
  const raw = (k: string) => rows?.find((r) => r.key === k)?.value;
  const num = (k: string, fallback: number) => {
    const n = Number(raw(k));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const text = (k: string, fallback: string) => {
    const v = raw(k);
    return typeof v === 'string' && v.trim() ? v.trim() : fallback;
  };

  const alertRaw = raw('alert_recipients');
  const alertRecipients: Record<string, string[]> = {};
  if (alertRaw && typeof alertRaw === 'object' && !Array.isArray(alertRaw)) {
    for (const [k, v] of Object.entries(alertRaw)) {
      const list = emailList(v);
      if (list.length) alertRecipients[k] = list;
    }
  }
  if (!alertRecipients.default) alertRecipients.default = DEFAULT_SETTINGS.alertRecipients.default;

  const linksRaw = raw('review_links');
  const reviewLinks: Record<string, string> = {};
  if (linksRaw && typeof linksRaw === 'object' && !Array.isArray(linksRaw)) {
    for (const [k, v] of Object.entries(linksRaw)) {
      if (typeof v === 'string' && /^https:\/\//.test(v.trim())) reviewLinks[k] = v.trim();
    }
  }

  const replyTo = raw('reply_to');
  return {
    minLeadBusinessDays: num('min_lead_business_days', DEFAULT_SETTINGS.minLeadBusinessDays),
    responseSlaBusinessHours: num('response_sla_business_hours', DEFAULT_SETTINGS.responseSlaBusinessHours),
    emailsEnabled: raw('emails_enabled') === true,
    alertRecipients,
    remindersEnabled: raw('reminders_enabled') === true,
    reminderRecipients: emailList(raw('reminder_recipients')),
    reviewLinks,
    replyFromName: text('reply_from_name', DEFAULT_SETTINGS.replyFromName),
    replyTo: isEmailish(replyTo) ? replyTo.trim().toLowerCase() : DEFAULT_SETTINGS.replyTo,
  };
}

/** Who gets alerts for a lead at this location (null = no location chosen). */
export function alertRecipientsFor(settings: CateringSettings, location: string | null): string[] {
  return (location && settings.alertRecipients[location]?.length ? settings.alertRecipients[location] : settings.alertRecipients.default) ?? [];
}

export interface BadgeLead {
  stage: Stage;
  location: string | null;
  event_date: string | null;
  created_at: string;
  /** Old orders not yet checked against invoices (migration 0012). */
  not_verified?: boolean;
}

export type Badge =
  | { kind: 'needs-reply'; label: string }
  | { kind: 'event-soon'; label: string }
  | { kind: 'closed-day'; label: string }
  | { kind: 'mark-completed'; label: string };

const OPEN_STAGES: Stage[] = ['new', 'contacted', 'quoted', 'confirmed'];

/** Badges for a lead, in display order. */
export function leadBadges(
  lead: BadgeLead,
  now: Date,
  settings: CateringSettings,
  closures: Closure[]
): Badge[] {
  const badges: Badge[] = [];
  if (needsReply(lead, now, settings, closures)) badges.push({ kind: 'needs-reply', label: 'Needs reply' });

  if (lead.event_date && OPEN_STAGES.includes(lead.stage)) {
    const today = nyParts(now).ymd;
    if (lead.stage === 'confirmed' && lead.event_date < today) {
      badges.push({ kind: 'mark-completed', label: 'Mark completed?' });
    } else if (isShortNotice(lead.location, lead.event_date, now, settings.minLeadBusinessDays, closures)) {
      badges.push({ kind: 'event-soon', label: 'Event soon' });
    }
    const closed = closedReason(lead.location, lead.event_date, closures);
    if (closed) badges.push({ kind: 'closed-day', label: `Closed day: ${closed}` });
  }
  return badges;
}

/** Still `new` after the response time limit, counted in business hours.
 *  Old orders that are not verified never need a reply. */
export function needsReply(lead: BadgeLead, now: Date, settings: CateringSettings, closures: Closure[]) {
  if (lead.stage !== 'new' || lead.not_verified) return false;
  const minutes = businessMinutesBetween(lead.location, new Date(lead.created_at), now, closures);
  return minutes >= settings.responseSlaBusinessHours * 60;
}

/** Short relative age: "3h", "2d". */
export function ageLabel(iso: string, now: Date): string {
  const mins = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

/** "Thu, Dec 3" for a date column. */
export function formatEventDate(ymd: string | null): string {
  if (!ymd) return 'No date';
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const thisYear = nyParts(new Date()).ymd.slice(0, 4) === String(y);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(thisYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
}

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });

// ---------- Documents (invoices and other files on a customer) ----------

export const CATERING_DOC_BUCKET = 'catering-documents';
export const CATERING_DOC_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'];
export const CATERING_DOC_MAX_BYTES = 10 * 1024 * 1024;

export const DOC_KINDS = [
  { value: 'invoice', label: 'Invoice' },
  { value: 'order_form', label: 'Order form' },
  { value: 'receipt', label: 'Receipt' },
  { value: 'event_sign', label: 'Event sign' },
  { value: 'other', label: 'Other' },
] as const;
export type DocKind = (typeof DOC_KINDS)[number]['value'];
export const isDocKind = (v: unknown): v is DocKind => DOC_KINDS.some((k) => k.value === v);

export interface CateringDocument {
  id: string;
  customer_id: string;
  lead_id: string | null;
  kind: DocKind;
  title: string;
  invoice_number: string | null;
  amount_cents: number | null;
  paid_on: string | null;
  payment_method: string | null;
  note: string | null;
  file_name: string;
  created_at: string;
}

export const CATERING_DOC_COLUMNS =
  'id, customer_id, lead_id, kind, title, invoice_number, amount_cents, paid_on, payment_method, note, file_name, created_at';

/** The website's one "date and time" box ("2026-12-09T13:30") as a date and a
 *  readable time. A blank box gives neither: staff confirm by phone or email. */
export function splitEventAt(raw: string | null): { date: string | null; time: string | null } {
  const m = (raw ?? '').trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}:\d{2}))?/);
  if (!m) return { date: null, time: null };
  return { date: m[1], time: m[2] ? formTime(m[2]) : null };
}

/** A time from the website's time picker ("13:30") as staff read it ("1:30 PM").
 *  Anything else (older browsers send what was typed) is kept as written. */
export function formTime(raw: string | null): string | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  const m = v.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::\d{2})?$/);
  if (!m) return v.slice(0, 40);
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
