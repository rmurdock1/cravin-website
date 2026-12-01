import { addDays, weekdayOf } from '@/lib/business-days';

// Suggested closure dates for the Catering settings page: US federal holidays
// on their actual dates (not the "observed" weekday), plus the Friday after
// Thanksgiving. They are only suggestions; nothing is closed until an owner
// adds it.

export interface HolidaySuggestion {
  date: string; // YYYY-MM-DD
  reason: string;
}

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** The nth given weekday (0 = Sunday) of a month; n = -1 for the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  if (n > 0) {
    const first = ymd(year, month, 1);
    const offset = (weekday - weekdayOf(first) + 7) % 7;
    return addDays(first, offset + (n - 1) * 7);
  }
  const last = addDays(month === 12 ? ymd(year + 1, 1, 1) : ymd(year, month + 1, 1), -1);
  return addDays(last, -((weekdayOf(last) - weekday + 7) % 7));
}

export function holidaysForYear(year: number): HolidaySuggestion[] {
  const thanksgiving = nthWeekday(year, 11, 4, 4);
  return [
    { date: ymd(year, 1, 1), reason: "New Year's Day" },
    { date: nthWeekday(year, 1, 1, 3), reason: 'Martin Luther King Jr. Day' },
    { date: nthWeekday(year, 2, 1, 3), reason: "Presidents' Day" },
    { date: nthWeekday(year, 5, 1, -1), reason: 'Memorial Day' },
    { date: ymd(year, 6, 19), reason: 'Juneteenth' },
    { date: ymd(year, 7, 4), reason: 'Independence Day' },
    { date: nthWeekday(year, 9, 1, 1), reason: 'Labor Day' },
    { date: nthWeekday(year, 10, 1, 2), reason: 'Columbus Day' },
    { date: ymd(year, 11, 11), reason: 'Veterans Day' },
    { date: thanksgiving, reason: 'Thanksgiving' },
    { date: addDays(thanksgiving, 1), reason: 'Day after Thanksgiving' },
    { date: ymd(year, 12, 25), reason: 'Christmas Day' },
  ];
}

/** Holidays from `today` through the next 12 months, skipping Sundays (the
 *  stores are closed every Sunday anyway). */
export function upcomingHolidays(today: string): HolidaySuggestion[] {
  const end = addDays(today, 365);
  const year = Number(today.slice(0, 4));
  return [...holidaysForYear(year), ...holidaysForYear(year + 1)]
    .filter((h) => h.date >= today && h.date <= end && weekdayOf(h.date) !== 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}
