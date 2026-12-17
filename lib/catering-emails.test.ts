import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoReply,
  buildReminder,
  buildStaffAlert,
  chooseVariant,
  closedNow,
  firstName,
  nextOpening,
  type EmailCustomer,
  type EmailLead,
} from '@/lib/catering-emails';
import { alertRecipientsFor, DEFAULT_SETTINGS, parseSettings } from '@/lib/catering';
import type { Closure } from '@/lib/business-days';

// December 2026 is Eastern Standard Time (UTC-5). Tue Dec 1, Sat Dec 5, Sun Dec 6, Mon Dec 7.
const et = (local: string) => new Date(`${local}-05:00`);
const settings = DEFAULT_SETTINGS;
const closures: Closure[] = [{ location: null, date: '2026-12-25', reason: 'Christmas Day' }];

const lead = (over: Partial<EmailLead> = {}): EmailLead => ({
  id: 'lead-1',
  location: 'ossining',
  event_date: '2026-12-10',
  event_time: null,
  guest_count: 25,
  event_type: 'corporate',
  utensils_needed: true,
  message: null,
  cart: [{ id: 'jerk-chicken', name: 'Jerk Chicken', size: 'full', qty: 2, price_cents: 17500 }],
  cart_total_cents: 69900,
  created_at: '2026-12-01T15:00:00Z',
  ...over,
});
const customer: EmailCustomer = { full_name: 'Jane Smith', email: 'jane@example.com', phone: '+19145550100', company: null };

const BAD_CHARS = /[–—]|\p{Extended_Pictographic}/u;

test('a Saturday 9 pm request promises Monday and says we are closed now', () => {
  const now = et('2026-12-05T21:00:00');
  assert.equal(closedNow('ossining', now, []), true);
  const email = buildAutoReply(lead(), customer, 'standard', now, []);
  assert.match(email.text, /We are closed right now, and a member of our team will get back to you by Monday, Dec 7\./);
  assert.match(email.text, /If you need us sooner, call or text our catering line at \(914\) 313-3899\./);
});

test('a weekday request during hours promises the next business day', () => {
  const now = et('2026-12-01T11:00:00');
  const email = buildAutoReply(lead(), customer, 'standard', now, []);
  assert.equal(email.subject, 'We got your catering request for Thursday, Dec 10');
  assert.match(email.text, /^Hi Jane,/);
  assert.match(email.text, /for Thursday, Dec 10 at our Ossining location for 25 guests\./);
  assert.match(email.text, /get back to you by Wednesday, Dec 2\./);
  assert.match(email.text, /- 2 x Jerk Chicken \(Full Pan\)/);
  assert.match(email.text, /- Estimated total: \$699/);
});

test('a Sunday event gets the closed date reply', () => {
  const now = et('2026-12-01T11:00:00');
  const l = lead({ event_date: '2026-12-13' });
  assert.equal(chooseVariant(l, now, settings, closures), 'closed_date');
  const email = buildAutoReply(l, customer, 'closed_date', now, closures);
  assert.equal(email.subject, 'About your catering request for Sunday, Dec 13');
  assert.match(email.text, /Our Ossining location is closed on Sundays, so we cannot prepare food for pickup on Sunday, Dec 13\./);
  assert.match(email.text, /We will reach out by Wednesday, Dec 2/);
});

test('a closure date names the reason, and with no location speaks for every store', () => {
  const now = et('2026-12-01T11:00:00');
  const l = lead({ location: null, event_date: '2026-12-25' });
  assert.equal(chooseVariant(l, now, settings, closures), 'closed_date');
  const email = buildAutoReply(l, customer, 'closed_date', now, closures);
  assert.match(email.text, /Our restaurants are closed on Friday, Dec 25 for Christmas Day/);
});

test('an event inside the minimum notice gets the short notice reply', () => {
  const now = et('2026-12-01T11:00:00');
  assert.equal(chooseVariant(lead({ event_date: '2026-12-02' }), now, settings, closures), 'short_notice');
  assert.equal(chooseVariant(lead({ event_date: '2026-12-03' }), now, settings, closures), 'standard');
  assert.equal(chooseVariant(lead({ event_date: null }), now, settings, closures), 'standard');
  assert.equal(chooseVariant(lead({ event_date: '2026-11-20' }), now, settings, closures), 'standard');

  const email = buildAutoReply(lead({ event_date: '2026-12-02', location: null }), customer, 'short_notice', now, closures);
  assert.match(email.text, /the fastest way to get an answer is to call or text our catering line at \(914\) 313-3899\. We will also reply by email/);
  assert.match(email.html, /<a href="tel:\+19143133899"/);
  assert.match(email.text, /We will also reply by email by Wednesday, Dec 2\./);
});

test('short notice after closing tells them when we open', () => {
  const now = et('2026-12-05T22:30:00');
  assert.equal(nextOpening('ossining', now, []), 'Monday, Dec 7 at 8 AM');
  assert.equal(nextOpening('ossining', et('2026-12-01T06:00:00'), []), 'today at 8 AM');
  const email = buildAutoReply(lead({ event_date: '2026-12-07' }), customer, 'short_notice', now, []);
  assert.match(email.text, /We are closed right now and open again Monday, Dec 7 at 8 AM\./);
});

test('customer emails never contain em dashes, en dashes or emoji', () => {
  const now = et('2026-12-05T21:00:00');
  const leads = [lead(), lead({ location: null, event_date: null, cart: null, message: 'Hi — can you do 50?' })];
  for (const l of leads) {
    for (const v of ['standard', 'closed_date', 'short_notice'] as const) {
      const email = buildAutoReply({ ...l, event_date: l.event_date ?? '2026-12-06' }, customer, v, now, closures);
      // The customer's own words are quoted back as typed; everything else must be clean.
      const ours = email.text.replace(/Your message: .*/, '');
      assert.doesNotMatch(email.subject + ours, BAD_CHARS, `${v}: ${email.subject}`);
    }
  }
});

test('html escapes what the customer typed', () => {
  const email = buildAutoReply(lead({ message: '<script>alert(1)</script>' }), customer, 'standard', et('2026-12-01T11:00:00'), []);
  assert.ok(!email.html.includes('<script>'));
  assert.ok(email.html.includes('&lt;script&gt;'));
});

test('staff alert subject matches the spec and flags short notice and closed days', () => {
  const url = 'https://www.cravinjc.com/admin/catering/lead-1';
  const a = buildStaffAlert(lead({ event_date: '2026-12-03' }), customer, 'standard', url, []);
  assert.equal(a.subject, 'New catering lead: $699, Ossining, Thu Dec 3 (25 guests)');
  assert.match(a.text, /Open the lead: https:\/\/www\.cravinjc\.com\/admin\/catering\/lead-1/);
  assert.match(a.html, /<a href="https:\/\/www\.cravinjc\.com\/admin\/catering\/lead-1"[^>]*>/);
  const s = buildStaffAlert(lead({ location: null, cart: null, cart_total_cents: null, guest_count: null }), customer, 'short_notice', url, []);
  assert.equal(s.subject, 'Short notice. New catering lead: No location chosen, Thu Dec 10');
  assert.match(s.text, /did not choose a location/);
  const c = buildStaffAlert(lead({ event_date: '2026-12-25' }), customer, 'closed_date', url, closures);
  assert.match(c.subject, /^Closed day\. /);
  assert.match(c.text, /\(Christmas Day\)/);
  const r = buildReminder(lead(), customer, 2, 8, url);
  assert.match(r.subject, /^Second reminder: catering lead needs a reply: Jane Smith, \$699, Ossining/);
});

test('first names are friendly', () => {
  assert.equal(firstName('SASHANA LEMARD'), 'Sashana');
  assert.equal(firstName('kimberly'), 'kimberly');
  assert.equal(firstName('  Taryn R Malcolm '), 'Taryn');
  assert.equal(firstName(''), 'there');
});

test('settings: alert recipients per location, and emails stay off unless switched on', () => {
  const s = parseSettings([
    { key: 'alert_recipients', value: { default: ['Catering@CravinJC.com'], ossining: ['oss@cravinjc.com', 'nope'] } },
    { key: 'reminder_recipients', value: ['owner@example.com'] },
    { key: 'emails_enabled', value: 'true' },
  ]);
  assert.deepEqual(alertRecipientsFor(s, null), ['catering@cravinjc.com']);
  assert.deepEqual(alertRecipientsFor(s, 'ossining'), ['oss@cravinjc.com']);
  assert.deepEqual(alertRecipientsFor(s, 'white-plains'), ['catering@cravinjc.com']);
  assert.deepEqual(s.reminderRecipients, ['owner@example.com']);
  assert.equal(s.emailsEnabled, false); // only a real JSON true turns emails on
  assert.equal(parseSettings([{ key: 'emails_enabled', value: true }]).emailsEnabled, true);
  assert.deepEqual(parseSettings(null).alertRecipients, { default: ['catering@cravinjc.com'] });
});

test('settings: reminders stay paused unless switched on', () => {
  assert.equal(parseSettings(null).remindersEnabled, false);
  assert.equal(parseSettings([{ key: 'reminders_enabled', value: 'true' }]).remindersEnabled, false);
  assert.equal(parseSettings([{ key: 'reminders_enabled', value: true }]).remindersEnabled, true);
});

test('customer emails carry the Cravin header and every location in the footer', () => {
  const e = buildAutoReply(lead({ location: null }), customer, 'standard', new Date('2026-12-01T15:00:00Z'), []);
  assert.match(e.html, /img src="https:\/\/www\.cravinjc\.com\/img\/logo-nav\.png"/);
  for (const name of ['Ossining', 'White Plains', 'Mount Vernon']) assert.ok(e.text.includes(`${name}: `), name);
  assert.ok(e.text.includes('cravinjc.com'));
  assert.ok(!/\u2014|\u2013/.test(e.text), 'no dashes in customer copy');
});

test('footer links every store to Google Maps by name and the sign-off is warm', () => {
  const e = buildAutoReply(lead({ location: 'ossining' }), customer, 'standard', new Date('2026-12-01T15:00:00Z'), []);
  for (const q of ['109%20Main%20Street', '74%20Mamaroneck%20Ave', '529%20Gramatan%20Ave']) {
    assert.ok(e.html.includes(`https://www.google.com/maps/search/?api=1&query=Cravin%20Jamaican%20Cuisine%20${q}`), q);
  }
  assert.match(e.text, /Looking forward to serving you,\nThe Cravin Family/);
  assert.match(e.html, /Looking forward to serving you,<br>The Cravin Family/);
});
