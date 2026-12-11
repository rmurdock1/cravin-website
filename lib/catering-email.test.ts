import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  contactsIn,
  extractBody,
  forwardedSender,
  htmlToText,
  parseAddress,
  parseGmailMessage,
  type GmailMessage,
} from './catering-email-parse';
import { changedFields, cleanProposal, describeAutoApplied, planOrderFill, planStageMove, PROPOSAL_SCHEMA, type EmailProposal } from './catering-email-proposal';

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

function message(over: { from: string; body: string; labels?: string[]; html?: boolean; headers?: { name: string; value: string }[] }): GmailMessage {
  return {
    id: 'm1',
    threadId: 't1',
    labelIds: over.labels ?? ['INBOX', 'UNREAD'],
    internalDate: String(Date.parse('2026-12-07T15:00:00Z')),
    snippet: over.body.slice(0, 50),
    payload: {
      mimeType: 'multipart/alternative',
      headers: [
        { name: 'From', value: over.from },
        { name: 'To', value: 'catering@cravinjc.com' },
        { name: 'Subject', value: 'Lunch order' },
        ...(over.headers ?? []),
      ],
      parts: over.html
        ? [{ mimeType: 'text/html', body: { data: b64(over.body) } }]
        : [
            { mimeType: 'text/plain', body: { data: b64(over.body) } },
            { mimeType: 'text/html', body: { data: b64(`<p>${over.body}</p>`) } },
          ],
    },
  };
}

test('parseAddress handles names, quotes and bare addresses', () => {
  assert.deepEqual(parseAddress('Jane Doe <Jane@Acme.com>'), { name: 'Jane Doe', email: 'jane@acme.com' });
  assert.deepEqual(parseAddress('"Doe, Jane" <jane@acme.com>'), { name: 'Doe, Jane', email: 'jane@acme.com' });
  assert.deepEqual(parseAddress('jane@acme.com'), { name: null, email: 'jane@acme.com' });
  assert.deepEqual(parseAddress(null), { name: null, email: null });
});

test('extractBody prefers plain text and falls back to HTML as text', () => {
  const plain = message({ from: 'a@b.com', body: 'Hello\r\nthere' });
  assert.equal(extractBody(plain.payload), 'Hello\nthere');
  const html = message({ from: 'a@b.com', body: '<div>Hi&nbsp;team</div><p>40 guests &amp; drinks</p><style>p{}</style>', html: true });
  assert.equal(extractBody(html.payload), 'Hi team\n40 guests & drinks');
  assert.equal(htmlToText('a<br>b'), 'a\nb');
});

test('a staff forward is credited to the original customer', () => {
  const body = 'FYI see below\n\n---------- Forwarded message ---------\nFrom: Maria Lopez <maria@acme.com>\nDate: Mon, Dec 7\nSubject: Lunch\n\nCan we do 40 people?';
  assert.deepEqual(forwardedSender(body), { name: 'Maria Lopez', email: 'maria@acme.com' });
  const p = parseGmailMessage(message({ from: 'Golda <golda@cravinjc.com>', body }));
  assert.equal(p.from_email, 'maria@acme.com');
  assert.equal(p.from_name, 'Maria Lopez');
  assert.equal(p.forwarded_by, 'golda@cravinjc.com');
  assert.equal(p.skip_reason, null);
});

test('rules skip mail that needs no AI', () => {
  const own = parseGmailMessage(message({ from: 'Cravin <catering@cravinjc.com>', body: 'New catering lead: Jane' }));
  assert.equal(own.skip_reason, 'Sent by the catering tool');
  const promo = parseGmailMessage(message({ from: 'deals@shop.com', body: 'Sale', labels: ['INBOX', 'CATEGORY_PROMOTIONS'] }));
  assert.equal(promo.skip_reason, 'Promotions or social');
  const auto = parseGmailMessage(message({ from: 'jane@acme.com', body: 'Out of office', headers: [{ name: 'Auto-Submitted', value: 'auto-replied' }] }));
  assert.equal(auto.skip_reason, 'Automatic reply');
  const customer = parseGmailMessage(message({ from: 'jane@acme.com', body: 'Can you cater Friday?' }));
  assert.equal(customer.skip_reason, null);
  assert.equal(customer.received_at, '2026-12-07T15:00:00.000Z');
});

test('contactsIn finds customer emails and phones but not ours', () => {
  const c = contactsIn('golda@cravinjc.com', 'Call Maria at (914) 555-0142 or maria@acme.com. Our store: (914) 432-7776, catering@cravinjc.com');
  assert.deepEqual(c.emails, ['maria@acme.com']);
  assert.deepEqual(c.phones, ['+19145550142']);
});

test('contactsIn ignores the staff signature quoted under a customer reply', () => {
  const body = [
    'Thanks! My cell is 914-555-0199.',
    '',
    'On Mon, Aug 3, 2026 at 10:00 AM Golda Staff <golda.staff@gmail.com> wrote:',
    '> Here is the menu.',
    '> Golda Staff, Catering Director',
    '> (914) 555-0100 (Cell)',
    '> golda.staff@gmail.com',
  ].join('\n');
  const c = contactsIn('mary@acme.com', body);
  assert.deepEqual(c.emails, ['mary@acme.com']);
  assert.deepEqual(c.phones, ['+19145550199']);
  // Unquoted Outlook style history is cut too.
  const outlook = contactsIn('mary@acme.com', 'Yes please.\n\nFrom: Golda <golda.staff@gmail.com>\nSent: Monday\nCall (914) 555-0100');
  assert.deepEqual(outlook.phones, []);
});

test('contactsIn matches mail we sent by its recipients and skips staff', () => {
  const team = { emails: new Set(['golda.staff@gmail.com']), phones: new Set(['+19145550100']) };
  const c = contactsIn('catering@cravinjc.com', 'Hi Mary,\nGolda\n(914) 555-0100\ngolda.staff@gmail.com', {
    to: 'Mary <mary@acme.com>, catering@cravinjc.com',
    team,
  });
  assert.deepEqual(c.emails, ['mary@acme.com']);
  assert.deepEqual(c.phones, []);
  // A staff member forwarding from a personal address: the quoted customer comes first.
  const fwd = contactsIn('owner@home.com', 'FYI\n---------- Forwarded message ---------\nFrom: Kim <kim@hall.com>\nDate: Dec 1\n\nNeed food. Golda golda.staff@example.com', {
    to: 'catering@cravinjc.com',
    team: { emails: new Set(['owner@home.com']), phones: new Set() },
  });
  assert.deepEqual(fwd.emails, ['kim@hall.com']);
  // A website form notification forwarded from Apple Mail: the customer is the Reply-To.
  const form = contactsIn('owner@home.com', 'Best,\nR\n\nBegin forwarded message:\n\n> From: "www.cravinjc.com" <formresponses@netlify.com>\n> Date: Nov 30\n> To: <owner@home.com>\n> Subject: Cravin has a form entry!\n> Reply-To: <nia@cause.org>\n> \n> Full Name: Nia', {
    to: 'golda.staff@example.com',
    team: { emails: new Set(['owner@home.com']), phones: new Set() },
  });
  assert.deepEqual(form.emails, ['nia@cause.org']);
});

test('cleanProposal keeps valid fields and drops the rest', () => {
  const p = cleanProposal(
    {
      about_catering: true,
      kind: 'order_update',
      summary: 'Maria wants 60 guests — not 40.',
      customer: { full_name: 'Maria Lopez', email: 'MARIA@acme.com', phone: '914 555 0142', company: null },
      lead_ref: 'O2',
      match_confidence: 'high',
      match_reason: 'same email',
      changes: { event_date: '2026-12-21', event_time: '12-2pm', guest_count: 60, location: 'White Plains', event_type: 'party', utensils_needed: true },
      stage: 'spam',
      note: 'Vegetarian option for 5',
    },
    new Set(['O1', 'O2'])
  );
  assert.equal(p.lead_ref, 'O2');
  assert.equal(p.customer.email, 'maria@acme.com');
  assert.equal(p.changes.location, 'white-plains');
  assert.equal(p.changes.event_type, null); // not one of ours
  assert.equal(p.stage, null); // emails never suggest New or Spam
  assert.ok(!p.summary.includes('—'));

  const unknownRef = cleanProposal({ about_catering: true, kind: 'x', lead_ref: 'O9', match_confidence: 'high', changes: { event_date: '12/21' } }, new Set(['O1']));
  assert.equal(unknownRef.lead_ref, null);
  assert.equal(unknownRef.match_confidence, null);
  assert.equal(unknownRef.kind, 'other');
  assert.equal(unknownRef.changes.event_date, null);
});

test('changedFields lists only details that differ from the order', () => {
  const changes = { event_date: '2026-12-21', event_time: null, guest_count: 60, location: null, event_type: null, utensils_needed: false };
  assert.deepEqual(changedFields(changes, { event_date: '2026-12-21', guest_count: 40, utensils_needed: null }), ['guest_count', 'utensils_needed']);
  assert.deepEqual(changedFields(changes, null), ['event_date', 'guest_count', 'utensils_needed']);
});

const proposal = (over: Partial<Omit<EmailProposal, 'changes'>> & { changes?: Partial<EmailProposal['changes']> } = {}): EmailProposal => ({
  about_catering: true,
  kind: 'confirmation',
  summary: 'Maria books lunch for 40.',
  customer: { full_name: 'Maria Lopez', email: 'maria@acme.com', phone: null, company: null },
  lead_ref: null,
  match_confidence: null,
  match_reason: null,
  stage: null,
  stage_reason: null,
  quote_amount: null,
  note: null,
  ...over,
  changes: { event_date: null, event_time: null, guest_count: null, location: null, event_type: null, utensils_needed: null, ...over.changes },
});
const opts = { today: '2026-12-07', customerKnown: true, sameDateOrder: false };

test('the sweep fills blank order details but leaves conflicts for review', () => {
  const p = proposal({ match_confidence: 'high', changes: { guest_count: 40, event_time: '12:30 PM' } });
  assert.deepEqual(planOrderFill(p, { guest_count: null, event_time: null, stage: 'confirmed' }, opts), {
    action: 'fill',
    fields: { event_time: '12:30 PM', guest_count: 40 },
  });
  // Same value on file is fine; a different one is not.
  assert.equal(planOrderFill(p, { guest_count: 40, event_time: null }, opts).action, 'fill');
  assert.equal(planOrderFill(p, { guest_count: 30, event_time: null }, opts).action, 'review');
  // Unsure which order, or a stage change: review.
  assert.equal(planOrderFill({ ...p, match_confidence: 'medium' }, { guest_count: null }, opts).action, 'review');
  assert.equal(planOrderFill({ ...p, stage: 'lost' }, { guest_count: null, stage: 'confirmed' }, opts).action, 'review');
});

test('the sweep adds only past booked orders that are not on file', () => {
  const past = proposal({ changes: { event_date: '2026-10-02', guest_count: 40 } });
  assert.equal(planOrderFill(past, null, opts).action, 'create');
  assert.equal(planOrderFill({ ...past, kind: 'new_request' }, null, opts).action, 'review'); // asked, never booked
  assert.equal(planOrderFill(proposal({ changes: { event_date: '2026-12-20' } }), null, opts).action, 'review'); // still ahead
  assert.equal(planOrderFill(past, null, { ...opts, sameDateOrder: true }).action, 'review');
  const noContact = { ...past, customer: { full_name: 'Maria', email: null, phone: null, company: null } };
  assert.equal(planOrderFill(noContact, null, { ...opts, customerKnown: false }).action, 'review');
  assert.equal(planOrderFill(noContact, null, opts).action, 'create');
});

test('describeAutoApplied says what was filled in', () => {
  assert.equal(describeAutoApplied(null), null);
  assert.equal(
    describeAutoApplied({ customer: ['phone', 'company'], order: ['guest_count', 'event_time'], lead_id: 'x' }),
    "Filled in automatically: the customer's phone and company; the order's guests, time."
  );
  assert.equal(describeAutoApplied({ new_order: true, lead_id: 'x' }), 'Filled in automatically: a past order.');
});

test('planStageMove: forward only, sure matches only, never Lost on its own', () => {
  const sure = { match_confidence: 'high' as const, quote_amount: null };
  const order = (stage: string, event_date: string | null = '2026-12-21') => ({ stage, event_date });
  const today = '2026-12-08';
  assert.deepEqual(planStageMove({ ...sure, stage: 'contacted' }, order('new'), today), { action: 'move', to: 'contacted', quoted_cents: null });
  assert.deepEqual(planStageMove({ ...sure, stage: 'quoted', quote_amount: 590.75 }, order('contacted'), today), {
    action: 'move',
    to: 'quoted',
    quoted_cents: 59075,
  });
  // Never backward, and nothing to do when already there.
  assert.deepEqual(planStageMove({ ...sure, stage: 'contacted' }, order('confirmed'), today), { action: 'none' });
  assert.deepEqual(planStageMove({ ...sure, stage: 'confirmed' }, order('confirmed'), today), { action: 'none' });
  // Unsure match, cancellations, closed or unchecked orders go to staff.
  assert.equal(planStageMove({ ...sure, match_confidence: 'medium', stage: 'confirmed' }, order('quoted'), today).action, 'review');
  assert.equal(planStageMove({ ...sure, stage: 'lost' }, order('quoted'), today).action, 'review');
  assert.equal(planStageMove({ ...sure, stage: 'confirmed' }, order('lost'), today).action, 'review');
  assert.equal(planStageMove({ ...sure, stage: 'confirmed' }, { ...order('new'), not_verified: true }, today).action, 'review');
  // Completed only once the event date has passed.
  assert.equal(planStageMove({ ...sure, stage: 'completed' }, order('confirmed'), today).action, 'review');
  assert.equal(planStageMove({ ...sure, stage: 'completed' }, order('confirmed', '2026-12-05'), today).action, 'move');
  assert.deepEqual(planStageMove({ ...sure, stage: 'confirmed' }, null, today), { action: 'none' });
});

test('cleanProposal: a quote without an amount only counts as contact', () => {
  const p = cleanProposal({ about_catering: true, kind: 'question', summary: 'x', stage: 'quoted', quote_amount: null, stage_reason: 'Sent prices' }, new Set());
  assert.equal(p.stage, 'contacted');
  const q = cleanProposal({ about_catering: true, kind: 'question', summary: 'x', stage: 'quoted', quote_amount: 699, stage_reason: 'Sent a quote' }, new Set());
  assert.equal(q.stage, 'quoted');
  assert.equal(q.quote_amount, 699);
});

test('describeAutoApplied mentions an automatic stage move', () => {
  assert.equal(
    describeAutoApplied({ lead_id: 'x', stage: { from: 'new', to: 'contacted' } }),
    'Moved the order from New to Contacted automatically. Filled in automatically: a note on the order.'
  );
});

test('the proposal schema stays within Claude\'s limit of 16 nullable fields', () => {
  let unions = 0;
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as Record<string, unknown>;
    if (Array.isArray(n.type) || Array.isArray(n.anyOf)) unions++;
    for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v);
  };
  walk(PROPOSAL_SCHEMA);
  assert.ok(unions <= 16, `${unions} nullable fields`);
});

test('emails the website sent are skipped even though Gmail files them under Sent', () => {
  const ses = { name: 'Message-ID', value: '<010001a262d506c0-1f8b1750@email.amazonses.com>' };
  const reminder = parseGmailMessage(
    message({ from: 'Cravin Catering <catering@cravinjc.com>', body: 'Second reminder', labels: ['SENT', 'INBOX'], headers: [ses] })
  );
  assert.equal(reminder.skip_reason, 'Sent by the catering tool');
  const marked = parseGmailMessage(
    message({ from: 'catering@cravinjc.com', body: 'We got your request', labels: ['SENT'], headers: [{ name: 'X-Cravin-Catering-Tool', value: '1' }] })
  );
  assert.equal(marked.skip_reason, 'Sent by the catering tool');
  // Golda replying from Gmail is read.
  const reply = parseGmailMessage(
    message({
      from: 'Cravin Catering <catering@cravinjc.com>',
      body: 'Hi Arlyn, a medium pan feeds about 15.',
      labels: ['SENT'],
      headers: [{ name: 'Message-ID', value: '<CAF1abc@mail.gmail.com>' }],
    })
  );
  assert.equal(reply.skip_reason, null);
});
