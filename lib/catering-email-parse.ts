import { normalizeEmail, normalizePhone } from '@/lib/catering-customers';
import { brand, locations } from '@/lib/site-data';

// Turning a Gmail API message into what email intake stores and reads. Pure
// functions only, so they can be tested; the Gmail calls are in
// lib/catering-email-sync.ts.

export const CATERING_MAILBOX = 'catering@cravinjc.com';
export const OWN_DOMAIN = 'cravinjc.com';
/** Stored per email (staff read it on the Inbox page). */
export const BODY_STORE_CHARS = 20_000;
/** Set on every email the website sends (lib/mail.ts), so intake can tell them apart. */
export const TOOL_HEADER = 'X-Cravin-Catering-Tool';

export interface GmailHeader {
  name: string;
  value: string;
}
export interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
}
export interface GmailMessage {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

export const header = (headers: GmailHeader[] | undefined, name: string) =>
  headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;

/** "Jane Doe <jane@x.com>" or "jane@x.com" to its parts. */
export function parseAddress(raw: string | null): { name: string | null; email: string | null } {
  if (!raw) return { name: null, email: null };
  const angle = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  if (angle) return { name: angle[1].trim() || null, email: normalizeEmail(angle[2]) };
  return { name: null, email: normalizeEmail(raw.trim()) };
}

const decode = (data: string) => Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" };

/** Readable text from an HTML email: block tags become line breaks, the rest is dropped. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos);/g, (_, e: string) => ENTITIES[e] ?? '')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The message text: the plain-text part if there is one, otherwise the HTML part as text. */
export function extractBody(payload: GmailPart | undefined): string {
  let plain: string | null = null;
  let html: string | null = null;
  const walk = (p: GmailPart | undefined) => {
    if (!p) return;
    if (p.filename) return; // attachments
    if (p.mimeType === 'text/plain' && p.body?.data && plain === null) plain = decode(p.body.data);
    else if (p.mimeType === 'text/html' && p.body?.data && html === null) html = decode(p.body.data);
    p.parts?.forEach(walk);
  };
  walk(payload);
  const text = plain ?? (html ? htmlToText(html) : '');
  return text.replace(/\r\n/g, '\n').trim();
}

/** Attachment file names, so staff and Claude know a menu or invoice came with it. */
export function attachmentNames(payload: GmailPart | undefined): string[] {
  const names: string[] = [];
  const walk = (p: GmailPart | undefined) => {
    if (!p) return;
    if (p.filename) names.push(p.filename);
    p.parts?.forEach(walk);
  };
  walk(payload);
  return names;
}

const isOwn = (email: string | null) => Boolean(email && email.endsWith(`@${OWN_DOMAIN}`));

/** When staff forward an email to catering@, the customer is the sender quoted
 *  in the body, not the staff member. Finds that quoted sender. */
export function forwardedSender(body: string): { name: string | null; email: string | null } | null {
  const marker = body.search(/-{3,}\s*Forwarded message\s*-{3,}|Begin forwarded message:|-{3,}\s*Original Message\s*-{3,}/i);
  if (marker < 0) return null;
  // Apple Mail quotes the forwarded headers with "> ".
  const after = body
    .slice(marker, marker + 2000)
    .split('\n')
    .map((l) => l.replace(/^\s*(?:>\s?)+/, ''))
    .join('\n');
  // Only the header block of the forwarded email: up to the first blank line after From.
  const fromAt = after.search(/^\s*\*?From:/im);
  if (fromAt < 0) return null;
  const end = after.indexOf('\n\n', fromAt);
  const block = end < 0 ? after : after.slice(0, end);
  const header = (name: string) => block.match(new RegExp(`^\\s*\\*?${name}:\\*?\\s*(.+)$`, 'im'))?.[1].trim() ?? null;
  // A website form notification comes from the form service; the customer is its Reply-To.
  const replyTo = header('Reply-To');
  const from = header('From');
  const pick = replyTo ?? from;
  return pick ? parseAddress(pick) : null;
}

export interface ParsedEmail {
  gmail_message_id: string;
  gmail_thread_id: string | null;
  received_at: string;
  from_email: string | null;
  from_name: string | null;
  to_emails: string | null;
  subject: string | null;
  snippet: string | null;
  body_text: string;
  forwarded_by: string | null;
  attachments: string[];
  /** Why the email is skipped without asking Claude; null when Claude should read it. */
  skip_reason: string | null;
}

/** Sent by the website (lib/mail.ts) rather than by a person. */
export function sentByTool(h: GmailHeader[] | undefined): boolean {
  if (header(h, TOOL_HEADER)) return true;
  return /@[\w.-]*amazonses\.com>?\s*$/i.test(header(h, 'Message-ID') ?? '');
}

/** Skips that need no AI: promotions, our own system emails, bounces and copies
 *  of website forms (those leads are already in the tool). */
export function skipReason(m: GmailMessage, fromEmail: string | null, forwardedBy: string | null, sweep = false): string | null {
  const labels = m.labelIds ?? [];
  const h = m.payload?.headers;
  // The sweep of older mail also reads archived mail; new mail must be in the inbox.
  // Staff replies sent from Gmail carry SENT; they show what staff told the customer.
  const sentByStaff = labels.includes('SENT') && !labels.includes('DRAFT');
  if (!sweep && !labels.includes('INBOX') && !sentByStaff) return 'Not in the inbox';
  if (labels.includes('DRAFT')) return 'Draft';
  if (labels.includes('CATEGORY_PROMOTIONS') || labels.includes('CATEGORY_SOCIAL')) return 'Promotions or social';
  // The tool's own emails (alerts, reminders, auto-replies to customers) go out
  // through Resend (Amazon SES) from catering@, and Gmail files them under SENT
  // as well, so SENT alone does not mean staff wrote it. Mail staff send from
  // Gmail has a Gmail Message-ID instead.
  if (fromEmail === CATERING_MAILBOX && (sentByTool(h) || (!forwardedBy && !sentByStaff))) return 'Sent by the catering tool';
  if (fromEmail && /^(mailer-daemon|postmaster)@/.test(fromEmail)) return 'Bounce';
  const auto = header(h, 'Auto-Submitted');
  if (auto && auto.toLowerCase() !== 'no') return 'Automatic reply';
  if (fromEmail && /@netlify\.com$/.test(fromEmail)) return 'Copy of a website form';
  return null;
}

/** `sweep`: the message comes from the sweep of older mail (archived mail counts). */
export function parseGmailMessage(m: GmailMessage, sweep = false): ParsedEmail {
  const h = m.payload?.headers;
  const from = parseAddress(header(h, 'From'));
  const body = extractBody(m.payload);
  const quoted = isOwn(from.email) ? forwardedSender(body) : null;
  const forwardedBy = quoted?.email && !isOwn(quoted.email) ? from.email : null;
  const dateHeader = header(h, 'Date');
  const received = m.internalDate
    ? new Date(Number(m.internalDate))
    : dateHeader && !Number.isNaN(Date.parse(dateHeader))
      ? new Date(dateHeader)
      : new Date();

  return {
    gmail_message_id: m.id,
    gmail_thread_id: m.threadId ?? null,
    received_at: received.toISOString(),
    // For a staff forward, the customer is the one who wrote the quoted email.
    from_email: forwardedBy ? quoted!.email : from.email,
    from_name: forwardedBy ? quoted!.name : from.name,
    to_emails: header(h, 'To')?.slice(0, 1000) ?? null,
    subject: header(h, 'Subject')?.slice(0, 500) ?? null,
    snippet: m.snippet?.slice(0, 500) ?? null,
    body_text: body.slice(0, BODY_STORE_CHARS),
    forwarded_by: forwardedBy,
    attachments: attachmentNames(m.payload),
    skip_reason: skipReason(m, from.email, forwardedBy, sweep),
  };
}

/** The part of a reply the sender wrote, without the older messages quoted
 *  under it. Signatures of whoever wrote earlier (often our own staff) live in
 *  that quoted part, so contact details there do not identify the sender. */
export function newText(body: string): string {
  const cuts = [
    /^On [^\n]{0,300}(?:\n[^\n]{0,300})?wrote:\s*$/m, // Gmail, Apple Mail
    /^-{2,}\s*(?:Original Message|Forwarded message)/im,
    /^\*?From:\*?[^\n]*\n\*?(?:Sent|Date):/m, // Outlook
    /^>/m,
  ]
    .map((re) => body.search(re))
    .filter((i) => i >= 0);
  return cuts.length ? body.slice(0, Math.min(...cuts)) : body;
}

export interface TeamContacts {
  emails: Set<string>;
  phones: Set<string>;
}

const EMAIL_IN_TEXT = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_IN_TEXT = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;

/** Email addresses and phone numbers that could identify the customer, most
 *  likely first.
 *  - A customer who wrote in is matched by their own address, plus phone
 *    numbers in what they wrote (not in the older messages quoted below it).
 *  - Mail from us or from staff is matched by the customer quoted in a
 *    forward. Only if there is none: the people it was sent to, then any other
 *    address in it.
 *  Our own addresses, store numbers and staff contacts are always left out. */
export function contactsIn(
  fromEmail: string | null,
  body: string,
  opts: { to?: string | null; forwarded?: boolean; team?: TeamContacts } = {}
): { emails: string[]; phones: string[] } {
  const team = opts.team ?? { emails: new Set<string>(), phones: new Set<string>() };
  const ourPhones = new Set([...locations.map((l) => l.phone), brand.cateringPhone, ...team.phones]);
  const usable = (e: string | null): e is string => Boolean(e && !isOwn(e) && !team.emails.has(e));
  const sender = normalizeEmail(fromEmail);
  const fromCustomer = usable(sender) && !opts.forwarded;

  const emails = new Set<string>();
  const add = (v: string | null | undefined) => {
    const e = normalizeEmail(v);
    if (usable(e)) emails.add(e);
  };
  let text = body;
  if (fromCustomer) {
    emails.add(sender);
    text = newText(body);
  } else {
    if (opts.forwarded) add(sender); // already the quoted customer
    add(forwardedSender(body)?.email);
    // Only when the forward does not name the customer: the recipients, then the rest.
    if (!emails.size) {
      for (const m of (opts.to ?? '').matchAll(EMAIL_IN_TEXT)) add(m[0]);
      for (const m of body.matchAll(EMAIL_IN_TEXT)) add(m[0]);
    }
  }
  const phones = new Set<string>();
  for (const m of text.matchAll(PHONE_IN_TEXT)) {
    const p = normalizePhone(m[0]);
    if (p && !ourPhones.has(p)) phones.add(p);
  }
  return { emails: [...emails].slice(0, 10), phones: [...phones].slice(0, 10) };
}

/** Mail staff sent from the catering inbox (not a forward of a customer's email). */
export const isOutgoing = (fromEmail: string | null, forwardedBy: string | null) => isOwn(fromEmail) && !forwardedBy;
