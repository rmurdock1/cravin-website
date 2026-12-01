import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holidaysForYear, upcomingHolidays } from '@/lib/holidays';

test('floating holidays land on the right dates', () => {
  const y2026 = Object.fromEntries(holidaysForYear(2026).map((h) => [h.reason, h.date]));
  assert.equal(y2026['Thanksgiving'], '2026-11-26');
  assert.equal(y2026['Day after Thanksgiving'], '2026-11-27');
  assert.equal(y2026['Columbus Day'], '2026-10-12');
  const y2027 = Object.fromEntries(holidaysForYear(2027).map((h) => [h.reason, h.date]));
  assert.equal(y2027['Martin Luther King Jr. Day'], '2027-01-18');
  assert.equal(y2027["Presidents' Day"], '2027-02-15');
  assert.equal(y2027['Memorial Day'], '2027-05-31');
  assert.equal(y2027['Labor Day'], '2027-09-06');
  assert.equal(y2027['Thanksgiving'], '2027-11-25');
});

test('upcoming holidays cover the next 12 months and skip Sundays', () => {
  const list = upcomingHolidays('2026-12-01');
  assert.equal(list[0].date, '2026-12-25');
  assert.ok(list.every((h) => h.date >= '2026-12-01' && h.date <= '2027-12-01'));
  // July 4, 2027 is a Sunday: the stores are closed anyway, so it isn't suggested.
  assert.ok(!list.some((h) => h.date === '2027-07-04'));
  assert.ok(list.some((h) => h.date === '2027-11-26' && h.reason === 'Day after Thanksgiving'));
});
