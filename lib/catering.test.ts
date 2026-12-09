import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, formTime, splitEventAt, leadBadges, leadValueCents, locationLabel, locationSlug, needsReply } from '@/lib/catering';

const et = (local: string) => new Date(`${local}-05:00`);

test('form location values map to slugs', () => {
  assert.equal(locationSlug('White Plains'), 'white-plains');
  assert.equal(locationSlug('ossining'), 'ossining');
  assert.equal(locationSlug(''), null);
  assert.equal(locationSlug('Bronx'), null);
  assert.equal(locationLabel(null), 'No location chosen');
});

test('lead value prefers final, then quote, then cart', () => {
  assert.deepEqual(leadValueCents({ final_cents: 500, quoted_cents: 400, cart_total_cents: 300 }), { cents: 500, basis: 'final' });
  assert.deepEqual(leadValueCents({ final_cents: null, quoted_cents: 0, cart_total_cents: 300 }), { cents: 0, basis: 'quote' });
  assert.deepEqual(leadValueCents({ final_cents: null, quoted_cents: null, cart_total_cents: 300 }), { cents: 300, basis: 'cart' });
  assert.equal(leadValueCents({ final_cents: null, quoted_cents: null, cart_total_cents: null }), null);
});

test('needs reply counts business hours, not clock hours', () => {
  const lead = { stage: 'new' as const, location: 'ossining', event_date: null, created_at: et('2026-11-28T20:00:00').toISOString() };
  // Sat 8 pm -> Mon 10 am is only 3 business hours.
  assert.equal(needsReply(lead, et('2026-11-30T10:00:00'), DEFAULT_SETTINGS, []), false);
  assert.equal(needsReply(lead, et('2026-11-30T11:00:00'), DEFAULT_SETTINGS, []), true);
  assert.equal(needsReply({ ...lead, stage: 'contacted' }, et('2026-12-05T11:00:00'), DEFAULT_SETTINGS, []), false);
  // Old orders that are not verified never need a reply.
  assert.equal(needsReply({ ...lead, not_verified: true }, et('2026-12-05T11:00:00'), DEFAULT_SETTINGS, []), false);
});

test('badges: closed day, event soon, and mark completed', () => {
  const now = et('2026-11-30T09:00:00');
  const base = { stage: 'contacted' as const, location: 'ossining', created_at: now.toISOString() };
  const sunday = leadBadges({ ...base, event_date: '2026-12-06' }, now, DEFAULT_SETTINGS, []).map((b) => b.kind);
  assert.deepEqual(sunday, ['closed-day']);
  const tomorrow = leadBadges({ ...base, event_date: '2026-12-01' }, now, DEFAULT_SETTINGS, []).map((b) => b.kind);
  assert.deepEqual(tomorrow, ['event-soon']);
  const past = leadBadges({ ...base, stage: 'confirmed', event_date: '2026-11-28' }, now, DEFAULT_SETTINGS, []).map((b) => b.kind);
  assert.deepEqual(past, ['mark-completed']);
  assert.deepEqual(leadBadges({ ...base, stage: 'lost', event_date: '2026-12-01' }, now, DEFAULT_SETTINGS, []), []);
});

test('formTime turns the time picker value into a readable time', () => {
  assert.equal(formTime('13:30'), '1:30 PM');
  assert.equal(formTime('09:05'), '9:05 AM');
  assert.equal(formTime('00:00'), '12:00 AM');
  assert.equal(formTime('12:00'), '12:00 PM');
  assert.equal(formTime('around noon'), 'around noon');
  assert.equal(formTime('  '), null);
  assert.equal(formTime(null), null);
});

test('splitEventAt reads the one date and time box', () => {
  assert.deepEqual(splitEventAt('2026-12-09T13:30'), { date: '2026-12-09', time: '1:30 PM' });
  assert.deepEqual(splitEventAt('2026-12-09'), { date: '2026-12-09', time: null });
  assert.deepEqual(splitEventAt(''), { date: null, time: null });
  assert.deepEqual(splitEventAt(null), { date: null, time: null });
});
