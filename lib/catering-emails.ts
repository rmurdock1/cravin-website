import { brand, locations, socialLinks } from '@/lib/site-data';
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

/**
 * How to reach us by phone. With a store: "call our Ossining location at (914) 432-7776".
 * With no store chosen, the phrase ends in a colon and every store follows as a list,
 * so each number is easy to read and tap.
 */
function callTo(location: string | null): { phrase: string; list: string[] | null } {
  const s = store(location);
  if (s) return { phrase: `call our ${s.shortName} location at ${s.phoneFormatted}.`, list: null };
  return { phrase: 'call any of our locations:', list: locations.map((l) => `${l.shortName}: ${l.phoneFormatted}`) };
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

// ---------- Branded layout ----------

// Email-safe layout: tables, inline styles and bgcolor attributes, since many
// mail apps ignore <style> blocks and CSS layout. Colors match the website.
const C = {
  dark: '#111110',
  gold: '#D4A04A',
  green: '#2A6B43',
  page: '#F5F0E8',
  card: '#FFFFFF',
  text: '#2C2825',
  muted: '#5A554E',
  rule: '#E8E1D5',
};
const LOGO_URL = `${brand.domain}/img/logo-nav.png`;
const SITE_LABEL = brand.domain.replace(/^https:\/\/(www\.)?/, '');

/** Web links and US phone numbers ("(914) 432-7776") become tappable links. Input is already escaped. */
function linkify(html: string): string {
  return html
    .replace(/(https:\/\/[^\s<]+)/g, `<a href="$1" style="color:${C.green}">$1</a>`)
    .replace(/\((\d{3})\) (\d{3})-(\d{4})/g, `<a href="tel:+1$1$2$3" style="color:${C.green};text-decoration:none;font-weight:bold">($1) $2-$3</a>`);
}

/** Google Maps search for the restaurant by name and address, so our Google profile comes up (not just the street address). */
export function mapsUrl(l: (typeof locations)[number]): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${brand.name} ${l.fullAddress}`)}`;
}

/**
 * Where to find us, for the customer footer. Each store name and address is our
 * own link to Google Maps: left as plain text, Gmail links some addresses itself
 * (to the bare street address) and not others.
 */
function locationsFooter(): { text: string; html: string } {
  const text = locations.map((l) => `${l.shortName}: ${l.fullAddress}, ${l.phoneFormatted}`).join('\n');
  const cells = locations
    .map(
      (l) =>
        `<td valign="top" width="33%" style="padding:0 6px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:${C.muted}">` +
        `<a href="${mapsUrl(l)}" style="color:${C.muted};text-decoration:none"><strong style="color:${C.text}">${escapeHtml(l.shortName)}</strong><br>` +
        `<span style="color:${C.muted};text-decoration:underline">${escapeHtml(l.address)}</span></a><br>` +
        `<a href="tel:${l.phone}" style="color:${C.green};text-decoration:none">${escapeHtml(l.phoneFormatted)}</a></td>`
    )
    .join('');
  return { text, html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cells}</tr></table>` };
}

/**
 * Plain text and branded HTML from paragraphs; a paragraph that is an array is
 * a list. Customer emails get the full footer (locations, website, social);
 * staff emails get a slim one.
 */
function render(paragraphs: (string | string[])[], audience: 'customer' | 'staff' = 'customer'): { text: string; html: string } {
  const body = paragraphs.map((p) => (Array.isArray(p) ? p.map((l) => `- ${l}`).join('\n') : p)).join('\n\n');
  const foot = locationsFooter();
  const text =
    audience === 'customer'
      ? `${body}\n\n--\n${brand.name}\n${foot.text}\n${SITE_LABEL}`
      : `${body}\n\n--\n${brand.name} catering`;

  const inner = paragraphs
    .map((p) =>
      Array.isArray(p)
        ? `<ul style="padding-left:20px;margin:0 0 16px">${p.map((l) => `<li style="margin:0 0 4px">${linkify(escapeHtml(l))}</li>`).join('')}</ul>`
        : `<p style="margin:0 0 16px">${linkify(escapeHtml(p)).replace(/\n/g, '<br>')}</p>`
    )
    .join('');

  const footer =
    audience === 'customer'
      ? `<tr><td bgcolor="${C.card}" style="padding:20px 26px 24px;border-top:1px solid ${C.rule}">${foot.html}</td></tr>` +
        `<tr><td align="center" style="padding:18px 20px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:${C.muted}">` +
        `<a href="${brand.domain}" style="color:${C.green};font-weight:bold;text-decoration:none">${SITE_LABEL}</a>` +
        ` &nbsp;&middot;&nbsp; <a href="${socialLinks.instagram}" style="color:${C.muted}">Instagram</a>` +
        ` &nbsp;&middot;&nbsp; <a href="${socialLinks.facebook}" style="color:${C.muted}">Facebook</a><br>` +
        `${escapeHtml(brand.name)}, serving authentic Jamaican food since ${brand.foundedYear}</td></tr>`
      : `<tr><td align="center" style="padding:14px 20px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${C.muted}">${escapeHtml(brand.name)} catering</td></tr>`;

  const logoSize = audience === 'customer' ? { w: 88, h: 100 } : { w: 53, h: 60 };
  const html =
    `<div style="margin:0;padding:0;background:${C.page}">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">` +
    `<tr><td align="center" bgcolor="${C.dark}" style="padding:${audience === 'customer' ? '22px' : '14px'} 20px;border-radius:10px 10px 0 0">` +
    `<a href="${brand.domain}"><img src="${LOGO_URL}" width="${logoSize.w}" height="${logoSize.h}" alt="${escapeHtml(brand.name)}" style="display:block;border:0;width:${logoSize.w}px;height:${logoSize.h}px"></a></td></tr>` +
    `<tr><td bgcolor="${C.gold}" style="height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>` +
    `<tr><td bgcolor="${C.card}" style="padding:28px 26px 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:${C.text}">${inner}</td></tr>` +
    footer +
    `</table></td></tr></table></div>`;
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
  const sign = 'Looking forward to serving you,\nThe Cravin Family';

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
    const c = callTo(lead.location);
    const call = isClosedNow
      ? `Your event is coming up soon, so the fastest way to get an answer is to call. We are closed right now and open again ${nextOpening(lead.location, now, closures)}. Please ${c.phrase}`
      : `Your event is coming up soon, so the fastest way to get an answer is to ${c.phrase}`;
    const emailToo = `We will also reply by email by ${replyBy}.`;
    return {
      subject: `Your catering request for ${date}`,
      ...render([
        hi,
        c.list ? `Thanks for reaching out! ${call}` : `Thanks for reaching out! ${call} ${emailToo}`,
        ...(c.list ? [c.list, emailToo] : []),
        'Here is what you sent us:',
        summary,
        sign,
      ]),
    };
  }

  const what = [
    'We received your catering request',
    date ? ` for ${date}` : '',
    s ? ` at our ${s.shortName} location` : '',
    lead.guest_count ? ` for ${lead.guest_count} guests` : '',
    '.',
  ].join('');
  const call = callTo(lead.location);
  const when = isClosedNow
    ? `We are closed right now, and a member of our team will get back to you by ${replyBy}.`
    : `A member of our team will get back to you by ${replyBy}.`;
  return {
    subject: date ? `We got your catering request for ${date}` : 'We got your catering request',
    ...render([
      hi,
      `Thanks for reaching out to Cravin! ${what}`,
      `${when} If you need us sooner, ${call.phrase}`,
      ...(call.list ? [call.list] : []),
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
    ], 'staff'),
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
    ], 'staff'),
  };
}
