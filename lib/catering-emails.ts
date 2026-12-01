import { locations } from '@/lib/site-data';
import {
  closureOn,
  formatDayLong,
  isShortNotice,
  nextBusinessDay,
  nyParts,
  weekdayOf,
  weeklyHours,
  type Closure,
} from '@/lib/business-days';
import { EVENT_TYPES, formatCents, labelOf, locationLabel, type CateringSettings } from '@/lib/catering';
import type { CartLine } from '@/lib/catering-pricing';

// The words in every catering email, as pure functions so they can be tested.
// Customer-facing copy rule: plain language, no em dashes, no emoji.

export interface EmailLead {
  id: string;
  location: string | null;
  event_date: string | null;
  event_time: string | null;
  guest_count: number | null;
  event_type: string | null;
  utensils_needed: boolean | null;
  message: string | null;
  cart: CartLine[] | null;
  cart_total_cents: number | null;
  price_mismatch?: boolean;
  created_at: string;
}

export interface EmailCustomer {
  full_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
}

export interface Email {
  subject: string;
  text: string;
  html: string;
}

export type AutoReplyVariant = 'standard' | 'closed_date' | 'short_notice';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---------- Small helpers ----------

/** First name as the customer would like to see it ("SASHANA LEMARD" -> "Sashana"). */
export function firstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? '';
  if (first.length > 1 && first === first.toUpperCase()) return first[0] + first.slice(1).toLowerCase();
  return first || 'there';
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const sizeLabel = (size: string) => (size === 'half' ? 'Half Pan' : size === 'full' ? 'Full Pan' : '');

const store = (slug: string | null) => locations.find((l) => l.id === slug) ?? null;

/** "8 AM", "8:30 PM" */
function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
}

/** "Thu Dec 3" for subjects. */
function shortDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d))
    .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .replace(',', '');
}

/** True when the restaurant (or every restaurant, with no location) is closed at this moment. */
export function closedNow(location: string | null, now: Date, closures: Closure[]): boolean {
  const { ymd, minutes } = nyParts(now);
  if (closureOn(location, ymd, closures)) return true;
  const hours = weeklyHours(location, weekdayOf(ymd));
  return !hours || minutes < hours.open || minutes >= hours.close;
}

/** When the restaurant next opens: "today at 8 AM" or "Monday, Dec 7 at 8 AM". */
export function nextOpening(location: string | null, now: Date, closures: Closure[]): string {
  const { ymd, minutes } = nyParts(now);
  const today = weeklyHours(location, weekdayOf(ymd));
  if (today && !closureOn(location, ymd, closures) && minutes < today.open) return `today at ${clock(today.open)}`;
  const day = nextBusinessDay(location, now, closures);
  const hours = weeklyHours(location, weekdayOf(day));
  return `${formatDayLong(day)}${hours ? ` at ${clock(hours.open)}` : ''}`;
}

/** Which auto-reply a new lead gets. */
export function chooseVariant(
  lead: Pick<EmailLead, 'location' | 'event_date'>,
  now: Date,
  settings: Pick<CateringSettings, 'minLeadBusinessDays'>,
  closures: Closure[]
): AutoReplyVariant {
  const today = nyParts(now).ymd;
  if (!lead.event_date || lead.event_date < today) return 'standard';
  const weeklyClosed = !weeklyHours(lead.location, weekdayOf(lead.event_date));
  if (weeklyClosed || closureOn(lead.location, lead.event_date, closures)) return 'closed_date';
  if (isShortNotice(lead.location, lead.event_date, now, settings.minLeadBusinessDays, closures)) return 'short_notice';
  return 'standard';
}

/** "call our Ossining location at (914) 432-7776" or every store when none was chosen. */
function callPhrase(location: string | null): string {
  const s = store(location);
  if (s) return `call our ${s.shortName} location at ${s.phoneFormatted}`;
  return `call any of our locations: ${locations.map((l) => `${l.shortName} at ${l.phoneFormatted}`).join(', ')}`;
}

/** What the customer asked for, one line each. */
export function summaryLines(lead: EmailLead, forStaff = false): string[] {
  const lines: string[] = [];
  if (lead.event_date) lines.push(`Event date: ${formatDayLong(lead.event_date)}${lead.event_time ? `, ${lead.event_time}` : ''}`);
  else if (lead.event_time) lines.push(`Time: ${lead.event_time}`);
  lines.push(`Location: ${lead.location ? locationLabel(lead.location) : forStaff ? 'No location chosen' : 'Not chosen yet'}`);
  if (lead.guest_count) lines.push(`Guests: ${lead.guest_count}`);
  if (lead.event_type) lines.push(`Event type: ${labelOf(EVENT_TYPES, lead.event_type)}`);
  if (lead.utensils_needed !== null) lines.push(`Plates and utensils: ${lead.utensils_needed ? 'Yes, please include' : 'No'}`);
  if (lead.cart?.length) {
    for (const l of lead.cart) {
      const size = sizeLabel(l.size);
      lines.push(`${l.qty} x ${l.name}${size ? ` (${size})` : ''}`);
    }
    if (lead.cart_total_cents) lines.push(`Estimated total: ${formatCents(lead.cart_total_cents)}`);
  }
  if (lead.message) {
    const m = lead.message.replace(/\s+/g, ' ').trim();
    lines.push(`${forStaff ? 'Message' : 'Your message'}: ${m.length > 500 ? `${m.slice(0, 500)}...` : m}`);
  }
  return lines;
}

/** Plain text and simple HTML from paragraphs; a paragraph that is an array is a list. */
function render(paragraphs: (string | string[])[]): { text: string; html: string } {
  const text = paragraphs.map((p) => (Array.isArray(p) ? p.map((l) => `- ${l}`).join('\n') : p)).join('\n\n');
  const html =
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222;max-width:560px">' +
    paragraphs
      .map((p) =>
        Array.isArray(p)
          ? `<ul style="padding-left:20px;margin:0 0 16px">${p.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`
          : `<p style="margin:0 0 16px">${escapeHtml(p).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</p>`
      )
      .join('') +
    '</div>';
  return { text, html };
}

// ---------- Customer auto-reply ----------

export function buildAutoReply(
  lead: EmailLead,
  customer: EmailCustomer,
  variant: AutoReplyVariant,
  now: Date,
  closures: Closure[]
): Email {
  const hi = `Hi ${firstName(customer.full_name)},`;
  const s = store(lead.location);
  const date = lead.event_date ? formatDayLong(lead.event_date) : null;
  const replyBy = formatDayLong(nextBusinessDay(lead.location, now, closures));
  const isClosedNow = closedNow(lead.location, now, closures);
  const summary = summaryLines(lead);
  const sign = 'The Cravin Family';

  if (variant === 'closed_date' && lead.event_date && date) {
    const closure = closureOn(lead.location, lead.event_date, closures);
    const where = s ? `Our ${s.shortName} location is` : 'Our restaurants are';
    const why = closure
      ? `${where} closed on ${date}${closure.reason?.trim() ? ` for ${closure.reason.trim()}` : ''}, so we cannot prepare food for pickup that day.`
      : `${where} closed on ${WEEKDAYS[weekdayOf(lead.event_date)]}s, so we cannot prepare food for pickup on ${date}.`;
    return {
      subject: `About your catering request for ${date}`,
      ...render([
        hi,
        `Thanks for thinking of Cravin! ${why}`,
        `We would still love to help. We will reach out by ${replyBy} to talk through options, like picking up your order the day before.`,
        'Here is what you sent us:',
        summary,
        sign,
      ]),
    };
  }

  if (variant === 'short_notice' && date) {
    const call = isClosedNow
      ? `Your event is coming up soon, so the fastest way to get an answer is to call. We are closed right now and open again ${nextOpening(lead.location, now, closures)}. Please ${callPhrase(lead.location)}.`
      : `Your event is coming up soon, so the fastest way to get an answer is to ${callPhrase(lead.location)}.`;
    return {
      subject: `Your catering request for ${date}`,
      ...render([hi, `Thanks for reaching out! ${call} We will also reply by email by ${replyBy}.`, 'Here is what you sent us:', summary, sign]),
    };
  }

  const what = [
    'We received your catering request',
    date ? ` for ${date}` : '',
    s ? ` at our ${s.shortName} location` : '',
    lead.guest_count ? ` for ${lead.guest_count} guests` : '',
    '.',
  ].join('');
  const when = isClosedNow
    ? `We are closed right now, and a member of our team will get back to you by ${replyBy}.`
    : `A member of our team will get back to you by ${replyBy}.`;
  return {
    subject: date ? `We got your catering request for ${date}` : 'We got your catering request',
    ...render([
      hi,
      `Thanks for reaching out to Cravin! ${what}`,
      `${when} If you need us sooner, ${callPhrase(lead.location)}.`,
      'Here is what you sent us:',
      summary,
      sign,
    ]),
  };
}

// ---------- Staff emails ----------

export const VARIANT_LABELS: Record<AutoReplyVariant, string> = {
  standard: 'standard',
  closed_date: 'closed date',
  short_notice: 'short notice',
};

function staffHeadline(lead: EmailLead): string {
  return [
    lead.cart_total_cents ? formatCents(lead.cart_total_cents) : null,
    locationLabel(lead.location),
    lead.event_date ? shortDay(lead.event_date) : 'no date',
  ]
    .filter(Boolean)
    .join(', ')
    .concat(lead.guest_count ? ` (${lead.guest_count} guests)` : '');
}

function contactLines(c: EmailCustomer): string[] {
  return [
    `Name: ${c.full_name}${c.company ? ` (${c.company})` : ''}`,
    c.phone ? `Phone: ${c.phone}` : 'Phone: not given',
    c.email ? `Email: ${c.email}` : 'Email: not given',
  ];
}

/** "New catering lead: $699, Ossining, Thu Dec 3 (25 guests)", flagged when short notice or a closed day. */
export function buildStaffAlert(
  lead: EmailLead,
  customer: EmailCustomer,
  variant: AutoReplyVariant,
  adminUrl: string,
  closures: Closure[]
): Email {
  const flag = variant === 'short_notice' ? 'Short notice. ' : variant === 'closed_date' ? 'Closed day. ' : '';
  const notes: string[] = [];
  if (variant === 'short_notice') notes.push('The event is sooner than our minimum notice. Call the customer if you can.');
  if (variant === 'closed_date' && lead.event_date) {
    const closure = closureOn(lead.location, lead.event_date, closures);
    notes.push(
      `The event falls on a day ${lead.location ? 'this location is' : 'we are'} closed${closure?.reason ? ` (${closure.reason})` : ''}. The customer was told we will reach out about options.`
    );
  }
  if (!lead.location) notes.push('The customer did not choose a location.');
  if (lead.price_mismatch) notes.push("Price check: the customer's screen showed a different total. The total here uses our prices.");

  return {
    subject: `${flag}New catering lead: ${staffHeadline(lead)}`,
    ...render([
      ...(notes.length ? [notes.join(' ')] : []),
      contactLines(customer),
      summaryLines(lead, true),
      `The customer was sent the ${VARIANT_LABELS[variant]} automatic reply.`,
      `Open the lead: ${adminUrl}`,
    ]),
  };
}

/** Reminder for a lead still in New past the response limit. */
export function buildReminder(
  lead: EmailLead,
  customer: EmailCustomer,
  which: 1 | 2,
  waitingHours: number,
  adminUrl: string
): Email {
  return {
    subject: `${which === 2 ? 'Second reminder' : 'Reminder'}: catering lead needs a reply: ${customer.full_name}, ${staffHeadline(lead)}`,
    ...render([
      `This catering request has waited about ${waitingHours} business hours without a reply. Once someone has called or emailed the customer, tap Mark contacted on the lead so the reminders stop.`,
      contactLines(customer),
      summaryLines(lead, true),
      `Open the lead: ${adminUrl}`,
    ]),
  };
}
