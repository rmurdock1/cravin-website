import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  businessMinutesBetween,
  closedReason,
  formatDayLong,
  isOpen,
  isShortNotice,
  isYmd,
  nextBusinessDay,
  nyParts,
  weeklyHours,
  type Closure,
} from '@/lib/business-days';

// November 2026 is Eastern Standard Time (UTC-5). DST ended Sunday Nov 1.
const et = (local: string) => new Date(`${local}-05:00`);
const thanksgiving: Closure[] = [
  { location: null, date: '2026-11-26', reason: 'Thanksgiving' },
  { location: 'ossining', date: '2026-11-27', reason: 'Day after Thanksgiving' },
];

test('Sundays are closed at every store', () => {
  assert.equal(isOpen('ossining', '2026-11-29'), false);
  assert.equal(isOpen(null, '2026-11-29'), false);
  assert.equal(closedReason('white-plains', '2026-11-29', []), 'Closed Sundays');
  assert.equal(isOpen('mount-vernon', '2026-11-30'), true);
});

test('closures apply to their location, or everywhere when location is null', () => {
  assert.equal(closedReason('white-plains', '2026-11-26', thanksgiving), 'Thanksgiving');
  assert.equal(closedReason('ossining', '2026-11-27', thanksgiving), 'Day after Thanksgiving');
  assert.equal(isOpen('white-plains', '2026-11-27', thanksgiving), true);
  // With no store chosen, a single store's closure doesn't close "Cravin".
  assert.equal(isOpen(null, '2026-11-27', thanksgiving), true);
});

test('a Saturday 9 pm request promises Monday', () => {
  const sat9pm = et('2026-11-28T21:00:00');
  assert.equal(nyParts(sat9pm).ymd, '2026-11-28');
  assert.equal(nextBusinessDay(null, sat9pm), '2026-11-30');
  assert.equal(formatDayLong('2026-11-30'), 'Monday, Nov 30');
});

test('next business day skips holidays and the store-specific closure', () => {
  const wedNight = et('2026-11-25T22:00:00');
  assert.equal(nextBusinessDay('white-plains', wedNight, thanksgiving), '2026-11-27');
  assert.equal(nextBusinessDay('ossining', wedNight, thanksgiving), '2026-11-28');
});

test('late-night UTC still uses the New York date', () => {
  // 11:30 pm Friday in New York is already Saturday in UTC.
  const friLate = et('2026-11-27T23:30:00');
  assert.equal(friLate.toISOString().slice(0, 10), '2026-11-28');
  assert.equal(nyParts(friLate).ymd, '2026-11-27');
  assert.equal(nextBusinessDay('white-plains', friLate), '2026-11-28');
});

test('weekly hours come from site-data, and "any store" spans the widest window', () => {
  assert.deepEqual(weeklyHours('ossining', 1), { open: 8 * 60, close: 20 * 60 });
  assert.deepEqual(weeklyHours(null, 4), { open: 8 * 60, close: 22 * 60 });
  assert.equal(weeklyHours('ossining', 0), null);
});

test('business minutes count only open hours on open days', () => {
  // Ossining: Sat 8 pm to 9 pm close = 60, Sunday closed, Monday 8 am to 10 am = 120.
  assert.equal(businessMinutesBetween('ossining', et('2026-11-28T20:00:00'), et('2026-11-30T10:00:00')), 180);
  // Overnight with nothing open adds nothing.
  assert.equal(businessMinutesBetween('ossining', et('2026-11-30T21:00:00'), et('2026-12-01T07:00:00')), 0);
  // A full-day closure is skipped.
  assert.equal(
    businessMinutesBetween('white-plains', et('2026-11-26T09:00:00'), et('2026-11-26T17:00:00'), thanksgiving),
    0
  );
  assert.equal(businessMinutesBetween('ossining', et('2026-11-30T10:00:00'), et('2026-11-30T09:00:00')), 0);
});

test('short notice means on or before the next business day', () => {
  const monMorning = et('2026-11-30T10:00:00');
  assert.equal(isShortNotice('ossining', '2026-11-30', monMorning, 1), true);
  assert.equal(isShortNotice('ossining', '2026-12-01', monMorning, 1), true);
  assert.equal(isShortNotice('ossining', '2026-12-02', monMorning, 1), false);
  assert.equal(isShortNotice('ossining', '2026-11-20', monMorning, 1), false); // past
  // Saturday asking for Monday: Sunday doesn't count, so it's short notice.
  assert.equal(isShortNotice(null, '2026-11-30', et('2026-11-28T12:00:00'), 1), true);
  assert.equal(isShortNotice(null, '2026-12-01', et('2026-11-28T12:00:00'), 1), false);
});

test('isYmd rejects impossible dates', () => {
  assert.equal(isYmd('2026-12-03'), true);
  assert.equal(isYmd('2026-02-30'), false);
  assert.equal(isYmd('12/03/2026'), false);
});
