import { locations } from '@/lib/site-data';

// Business-day calendar for catering. Weekly hours come from lib/site-data.ts
// (never duplicated here); one-off closures come from the business_closures
// table and are passed in by the caller. Every calculation is in the stores'
// time zone, America/New_York, whatever zone the server runs in.

export const TIME_ZONE = 'America/New_York';

/** A business_closures row (location null = all locations). */
export interface Closure {
  location: string | null;
  date: string; // YYYY-MM-DD
  reason?: string | null;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---------- Calendar-date helpers (YYYY-MM-DD, no time zone) ----------

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function weekdayOf(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export const isYmd = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && addDays(v, 0) === v;

/** The New York calendar date and minutes past midnight for an instant. */
export function nyParts(at: Date): { ymd: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0';
  return {
    ymd: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

// ---------- Weekly hours from site-data ----------

/** "8:00 AM" -> minutes past midnight. */
function parseClock(s: string): number | null {
  const m = s.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === 'PM') h += 12;
  return h * 60 + Number(m[2]);
}

export interface OpenWindow {
  open: number;
  close: number;
}

/** Opening window for one store on a weekday (0 = Sunday), or null if closed. */
function storeHours(locationId: string, weekday: number): OpenWindow | null {
  const loc = locations.find((l) => l.id === locationId);
  const row = loc?.hours.find((h) => h.day === WEEKDAYS[weekday]);
  if (!row || /closed/i.test(row.hours)) return null;
  const [a, b] = row.hours.split(/[–-]/);
  const open = a ? parseClock(a) : null;
  const close = b ? parseClock(b) : null;
  return open !== null && close !== null && close > open ? { open, close } : null;
}

/** Weekly hours for a store, or for "any store" when no location is chosen
 *  (open if at least one store is, from the earliest open to the latest close). */
export function weeklyHours(location: string | null, weekday: number): OpenWindow | null {
  const ids = location ? [location] : locations.map((l) => l.id);
  const windows = ids.map((id) => storeHours(id, weekday)).filter((w): w is OpenWindow => !!w);
  if (!windows.length) return null;
  return {
    open: Math.min(...windows.map((w) => w.open)),
    close: Math.max(...windows.map((w) => w.close)),
  };
}

// ---------- Open / closed ----------

/** The closure that applies to this location on this date, if any. With no
 *  location chosen, only an all-locations closure counts. */
export function closureOn(location: string | null, ymd: string, closures: Closure[]): Closure | undefined {
  return closures.find((c) => c.date === ymd && (c.location === null || (location !== null && c.location === location)));
}

/** Why a store is closed on a date ("Closed Sundays", a closure reason), or null if open. */
export function closedReason(location: string | null, ymd: string, closures: Closure[]): string | null {
  const closure = closureOn(location, ymd, closures);
  if (closure) return closure.reason?.trim() || 'Closed';
  if (!weeklyHours(location, weekdayOf(ymd))) return `Closed ${WEEKDAYS[weekdayOf(ymd)]}s`;
  return null;
}

export function isOpen(location: string | null, ymd: string, closures: Closure[] = []): boolean {
  return closedReason(location, ymd, closures) === null;
}

/** The first open day strictly after the New York date of `from`. This is the
 *  day a reply is promised by: Saturday night promises Monday. */
export function nextBusinessDay(location: string | null, from: Date, closures: Closure[] = []): string {
  let day = nyParts(from).ymd;
  for (let i = 0; i < 60; i++) {
    day = addDays(day, 1);
    if (isOpen(location, day, closures)) return day;
  }
  return day;
}

/** Business minutes elapsed between two instants, counting only open hours on
 *  open days. Used for "Needs reply" and response time. */
export function businessMinutesBetween(
  location: string | null,
  start: Date,
  end: Date,
  closures: Closure[] = []
): number {
  if (end <= start) return 0;
  const s = nyParts(start);
  const e = nyParts(end);
  let total = 0;
  let day = s.ymd;
  for (let i = 0; i < 400 && day <= e.ymd; i++, day = addDays(day, 1)) {
    if (!isOpen(location, day, closures)) continue;
    const hours = weeklyHours(location, weekdayOf(day));
    if (!hours) continue;
    const lo = Math.max(hours.open, day === s.ymd ? s.minutes : 0);
    const hi = Math.min(hours.close, day === e.ymd ? e.minutes : 24 * 60);
    if (hi > lo) total += hi - lo;
  }
  return total;
}

/** True when the event is sooner than the minimum notice: it falls on or before
 *  the Nth business day after today. Past dates are not "soon". */
export function isShortNotice(
  location: string | null,
  eventYmd: string,
  now: Date,
  minBusinessDays: number,
  closures: Closure[] = []
): boolean {
  const today = nyParts(now).ymd;
  if (eventYmd < today) return false;
  let cutoff = today;
  for (let i = 0; i < Math.max(1, minBusinessDays); i++) {
    cutoff = nextBusinessDay(location, new Date(`${cutoff}T12:00:00Z`), closures);
  }
  return eventYmd <= cutoff;
}

/** "Tuesday, Dec 2" for a YYYY-MM-DD date. */
export function formatDayLong(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
