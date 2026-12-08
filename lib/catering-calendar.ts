import { EVENT_TYPES, labelOf, locationLabel, NO_LOCATION_LABEL, STAGES, type Stage } from '@/lib/catering';

// What a catering order looks like on the catering@ Google Calendar. Pure
// functions only, so they can be tested; the Google calls are in
// lib/catering-calendar-sync.ts.

export const CALENDAR_TZ = 'America/New_York';
/** Orders in these stages belong on the calendar; Lost or Spam removes the event. */
export const CALENDAR_STAGES: Stage[] = ['new', 'contacted', 'quoted', 'confirmed', 'completed'];

/** Google Calendar colours by stage, so the stores can tell a request from a
 *  booked order at a glance. Ids are Google's fixed event colours. */
export const STAGE_COLORS: Record<string, { id: string; name: string }> = {
  new: { id: '6', name: 'Tangerine (orange)' },
  contacted: { id: '5', name: 'Banana (yellow)' },
  quoted: { id: '9', name: 'Blueberry (blue)' },
  confirmed: { id: '10', name: 'Basil (green)' },
  completed: { id: '8', name: 'Graphite (grey)' },
};

/** Stages where the order is not booked yet: the title says so. */
const NOT_BOOKED: Stage[] = ['new', 'contacted', 'quoted'];
/** How long an event lasts when the order gives only a start time. */
const DEFAULT_MINUTES = 60;

export interface CalendarLead {
  id: string;
  stage: Stage;
  location: string | null;
  event_date: string | null;
  event_time: string | null;
  guest_count: number | null;
  event_type: string | null;
  utensils_needed: boolean | null;
  not_verified?: boolean | null;
  customer: { full_name: string; email: string | null; phone: string | null; company: string | null } | null;
}

/** Old imported orders nobody has checked yet stay off until they are verified. */
export const belongsOnCalendar = (l: Pick<CalendarLead, 'stage' | 'event_date' | 'not_verified'>) =>
  CALENDAR_STAGES.includes(l.stage) && Boolean(l.event_date) && !l.not_verified;

/** Google accepts our own event ids if they use the letters a to v and digits, 5 to 1024 long.
 *  An order id with its dashes removed fits, so each order always maps to the same event. */
export const calendarEventId = (leadId: string) => `cravin${leadId.replace(/-/g, '').toLowerCase()}`;

const pad = (n: number) => String(n).padStart(2, '0');

/** Reads the free-text time staff or the website stored ("11:30 AM", "noon",
 *  "12-2pm", "13:00") into minutes after midnight. Returns null when it can't
 *  tell, and the event becomes an all-day event with the text in its notes. */
export function parseEventTime(raw: string | null): { start: number; end: number } | null {
  if (!raw) return null;
  const s = raw.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  if (!s) return null;

  const TIME = /(noon|midnight|(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?)/g;
  const found: { h: number; m: number; ap: 'am' | 'pm' | null; word: boolean }[] = [];
  for (const m of s.matchAll(TIME)) {
    if (m[1] === 'noon') found.push({ h: 12, m: 0, ap: 'pm', word: true });
    else if (m[1] === 'midnight') found.push({ h: 0, m: 0, ap: 'am', word: true });
    else {
      const h = Number(m[2]);
      const min = m[3] ? Number(m[3]) : 0;
      if (h > 23 || min > 59) return null;
      const ap = m[4] ? (m[4].startsWith('a') ? 'am' : 'pm') : null;
      found.push({ h, m: min, ap, word: false });
    }
    if (found.length === 2) break;
  }
  if (!found.length) return null;

  // "12-2pm": the first time borrows the second one's am/pm.
  if (found.length === 2 && !found[0].ap && found[1].ap && !found[1].word) {
    const borrowed = found[1].ap;
    // ...unless that would put the start after the end, as in "11-1pm".
    found[0].ap = borrowed === 'pm' && found[0].h !== 12 && found[0].h > found[1].h ? 'am' : borrowed;
  }
  const toMinutes = (t: (typeof found)[number]) => {
    let h = t.h;
    if (t.ap === 'pm' && h < 12) h += 12;
    else if (t.ap === 'am' && h === 12) h = 0;
    // No am/pm and a small hour: catering runs in the daytime, so 1 to 6 means afternoon.
    else if (!t.ap && h >= 1 && h <= 6) h += 12;
    return h * 60 + t.m;
  };

  const start = toMinutes(found[0]);
  let end = found.length === 2 ? toMinutes(found[1]) : start + DEFAULT_MINUTES;
  if (end <= start) end = start + DEFAULT_MINUTES;
  return { start, end: Math.min(end, 24 * 60 - 1) };
}

const clock = (ymd: string, minutes: number) => `${ymd}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`;

function phoneLabel(p: string | null) {
  if (!p) return null;
  const d = p.replace(/\D/g, '');
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : p;
}

const nextDay = (ymd: string) => new Date(Date.parse(`${ymd}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);

/** The Google Calendar event body for an order. No prices:
 *  the calendar is shared with the stores. */
export function buildCalendarEvent(lead: CalendarLead, orderUrl: string) {
  if (!lead.event_date) throw new Error('An order needs an event date to go on the calendar.');
  const c = lead.customer;
  const who = c?.company || c?.full_name || 'Catering order';
  const store = lead.location ? locationLabel(lead.location) : null;
  const time = parseEventTime(lead.event_time);

  const prefix = NOT_BOOKED.includes(lead.stage) ? `${labelOf(STAGES, lead.stage)} request` : 'Catering';
  const summary = [`${prefix}: ${who}`, lead.guest_count ? `${lead.guest_count} guests` : null].filter(Boolean).join(', ') +
    (store ? ` (${store})` : '');

  const lines = [
    c ? `Customer: ${c.full_name}${c.company && c.company !== c.full_name ? `, ${c.company}` : ''}` : null,
    phoneLabel(c?.phone ?? null) ? `Phone: ${phoneLabel(c?.phone ?? null)}` : null,
    c?.email ? `Email: ${c.email}` : null,
    `Store: ${store ?? NO_LOCATION_LABEL}`,
    lead.guest_count ? `Guests: ${lead.guest_count}` : null,
    lead.event_type ? `Event: ${labelOf(EVENT_TYPES, lead.event_type)}` : null,
    lead.utensils_needed === true ? 'Utensils: yes' : lead.utensils_needed === false ? 'Utensils: no' : null,
    lead.event_time && !time ? `Time: ${lead.event_time}` : null,
    `Status: ${labelOf(STAGES, lead.stage)}${NOT_BOOKED.includes(lead.stage) ? ' (not booked yet)' : ''}`,
    '',
    `Order: ${orderUrl}`,
    'Kept up to date by the Cravin catering tool. Edits made here are replaced on the next change to the order.',
  ].filter((l) => l !== null);

  return {
    summary,
    description: lines.join('\n'),
    start: time ? { dateTime: clock(lead.event_date, time.start), timeZone: CALENDAR_TZ } : { date: lead.event_date },
    end: time ? { dateTime: clock(lead.event_date, time.end), timeZone: CALENDAR_TZ } : { date: nextDay(lead.event_date) },
    colorId: STAGE_COLORS[lead.stage]?.id,
    status: 'confirmed',
    transparency: 'transparent', // doesn't mark catering@ as busy
    extendedProperties: { private: { cravinLeadId: lead.id } },
  };
}
