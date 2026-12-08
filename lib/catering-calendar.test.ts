import { test } from 'node:test';
import assert from 'node:assert/strict';
import { belongsOnCalendar, buildCalendarEvent, calendarEventId, parseEventTime, type CalendarLead } from './catering-calendar';

const hm = (r: { start: number; end: number } | null) =>
  r && [r.start, r.end].map((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`).join('-');

test('parseEventTime reads the usual ways a time is written', () => {
  assert.equal(hm(parseEventTime('11:30 AM')), '11:30-12:30');
  assert.equal(hm(parseEventTime('12:30 PM')), '12:30-13:30');
  assert.equal(hm(parseEventTime('11am')), '11:00-12:00');
  assert.equal(hm(parseEventTime('noon')), '12:00-13:00');
  assert.equal(hm(parseEventTime('13:00')), '13:00-14:00');
  assert.equal(hm(parseEventTime('2:00')), '14:00-15:00'); // small hour with no am/pm means afternoon
  assert.equal(hm(parseEventTime('6 p.m.')), '18:00-19:00');
  assert.equal(hm(parseEventTime('12-2pm')), '12:00-14:00');
  assert.equal(hm(parseEventTime('11-1pm')), '11:00-13:00');
  assert.equal(hm(parseEventTime('11:30 AM - 1:30 PM')), '11:30-13:30');
  assert.equal(hm(parseEventTime('5pm to 9pm')), '17:00-21:00');
});

test('parseEventTime gives up on text it cannot read', () => {
  assert.equal(parseEventTime(null), null);
  assert.equal(parseEventTime(''), null);
  assert.equal(parseEventTime('lunch time'), null);
  assert.equal(parseEventTime('25:00'), null);
});

const lead: CalendarLead = {
  id: '71de59f5-1234-4abc-8def-0123456789ab',
  stage: 'confirmed',
  location: 'ossining',
  event_date: '2026-12-21',
  event_time: '11:30 AM',
  guest_count: 55,
  event_type: 'corporate',
  utensils_needed: true,
  customer: { full_name: 'Kim Lee', email: 'kim@example.com', phone: '+19145550100', company: 'Tarrytown Rehab' },
};

test('event ids use only the characters Google allows', () => {
  const id = calendarEventId(lead.id);
  assert.match(id, /^[a-v0-9]{5,1024}$/);
  assert.equal(id, calendarEventId(lead.id.toUpperCase()));
});

test('every active order with a date goes on the calendar; lost, spam and unchecked imports do not', () => {
  assert.equal(belongsOnCalendar(lead), true);
  for (const stage of ['new', 'contacted', 'quoted', 'completed'] as const) assert.equal(belongsOnCalendar({ ...lead, stage }), true);
  assert.equal(belongsOnCalendar({ ...lead, stage: 'lost' }), false);
  assert.equal(belongsOnCalendar({ ...lead, stage: 'spam' }), false);
  assert.equal(belongsOnCalendar({ ...lead, not_verified: true }), false);
  assert.equal(belongsOnCalendar({ ...lead, event_date: null }), false);
});

test('buildCalendarEvent: timed event with customer details and no prices', () => {
  const e = buildCalendarEvent(lead, 'https://www.cravinjc.com/admin/catering/x');
  assert.equal(e.summary, 'Catering: Tarrytown Rehab, 55 guests (Ossining)');
  assert.deepEqual(e.start, { dateTime: '2026-12-21T11:30:00', timeZone: 'America/New_York' });
  assert.deepEqual(e.end, { dateTime: '2026-12-21T12:30:00', timeZone: 'America/New_York' });
  assert.match(e.description, /Phone: \(914\) 555-0100/);
  assert.match(e.description, /Order: https:\/\/www\.cravinjc\.com\/admin\/catering\/x/);
  assert.doesNotMatch(e.description, /\$/);
  assert.equal(e.colorId, '10'); // green: booked
  assert.match(e.description, /Status: Confirmed\n/);
});

test('buildCalendarEvent: requests not booked yet say so and get their own colour', () => {
  const n = buildCalendarEvent({ ...lead, stage: 'new' }, 'u');
  assert.equal(n.summary, 'New request: Tarrytown Rehab, 55 guests (Ossining)');
  assert.equal(n.colorId, '6');
  assert.match(n.description, /Status: New \(not booked yet\)/);
  assert.equal(buildCalendarEvent({ ...lead, stage: 'contacted' }, 'u').colorId, '5');
  assert.equal(buildCalendarEvent({ ...lead, stage: 'quoted' }, 'u').summary.startsWith('Quoted request: '), true);
});

test('buildCalendarEvent: all-day when the time cannot be read, grey when completed', () => {
  const e = buildCalendarEvent({ ...lead, stage: 'completed', event_time: 'lunch', location: null, customer: null }, 'u');
  assert.deepEqual(e.start, { date: '2026-12-21' });
  assert.deepEqual(e.end, { date: '2026-12-22' });
  assert.match(e.description, /Time: lunch/);
  assert.match(e.description, /Store: No location chosen/);
  assert.equal(e.colorId, '8');
});
