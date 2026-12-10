import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { formatDuration, summaryText, transcriptText, verifyQuoSignature } from '@/lib/quo';
import { customerPhone } from '@/lib/catering-calls';
import { contactsIn } from '@/lib/catering-email-parse';

const KEY = Buffer.from('a test signing key for quo webhooks');
const SECRET = `whsec_${KEY.toString('base64')}`;
const sign = (id: string, ts: string, body: string) =>
  `v1,${createHmac('sha256', KEY).update(`${id}.${ts}.${body}`).digest('base64')}`;

test('a webhook signed with the secret is accepted', () => {
  const body = '{"type":"call.transcript.completed","data":{"resource":{"callId":"AC123"}}}';
  const ts = '1765380000';
  const headers = { id: 'msg_1', timestamp: ts, signature: sign('msg_1', ts, body) };
  assert.equal(verifyQuoSignature(body, headers, SECRET, 1765380030), true);
  // Quo may send more than one signature; any match is enough.
  assert.equal(verifyQuoSignature(body, { ...headers, signature: `v1,bm90IGl0 ${headers.signature}` }, SECRET, 1765380030), true);
});

test('a webhook that was changed, is old or is unsigned is refused', () => {
  const body = '{"type":"call.transcript.completed"}';
  const ts = '1765380000';
  const headers = { id: 'msg_1', timestamp: ts, signature: sign('msg_1', ts, body) };
  assert.equal(verifyQuoSignature(`${body} `, headers, SECRET, 1765380030), false);
  assert.equal(verifyQuoSignature(body, { ...headers, id: 'msg_2' }, SECRET, 1765380030), false);
  assert.equal(verifyQuoSignature(body, headers, SECRET, 1765380000 + 10 * 60), false);
  assert.equal(verifyQuoSignature(body, { ...headers, signature: null }, SECRET, 1765380030), false);
  assert.equal(verifyQuoSignature(body, headers, `whsec_${Buffer.from('another key').toString('base64')}`, 1765380030), false);
});

test('the transcript reads as Cravin and Customer turns', () => {
  const text = transcriptText([
    { content: 'Hi, Cravin catering, this is Golda.', start: 0, end: 2, identifier: null, userId: 'US1' },
    { content: 'Hi! I want to order food', start: 2, end: 4, identifier: '+19145550100', userId: null },
    { content: 'for 40 people on the 20th.', start: 4, end: 6, identifier: '+19145550100', userId: null },
    { content: '  ', start: 6, end: 7, identifier: null, userId: 'US1' },
    { content: 'Sure, which store?', start: 7, end: 8, identifier: null, userId: 'US1' },
  ]);
  assert.equal(
    text,
    'Cravin: Hi, Cravin catering, this is Golda.\nCustomer: Hi! I want to order food for 40 people on the 20th.\nCravin: Sure, which store?'
  );
});

test('Quo summary, duration and the customer number', () => {
  assert.equal(summaryText({ summary: ['Wants lunch for 40.'], nextSteps: ['Send a quote.'] }), '- Wants lunch for 40.\nNext steps:\n- Send a quote.');
  assert.equal(summaryText({ summary: [], nextSteps: null }), null);
  assert.equal(summaryText(null), null);
  assert.equal(formatDuration(252), '4 min 12 s');
  assert.equal(formatDuration(120), '2 min');
  assert.equal(formatDuration(45), '45 s');
  assert.equal(formatDuration(null), 'length unknown');
  assert.equal(
    customerPhone({ participants: [{ phoneNumber: '+19143133899', actorId: null }, { phoneNumber: '+19145550100', actorId: null }] }),
    '+19145550100'
  );
  assert.equal(customerPhone({ participants: [{ phoneNumber: 'anonymous', actorId: null }, { phoneNumber: '+19143133899', actorId: null }] }), null);
});

test('the catering line in a signature never matches a customer', () => {
  const { phones } = contactsIn('jane@example.com', 'Thanks!\n\nGolda\nCatering line (914) 313-3899\nCell 914-555-0100');
  assert.deepEqual(phones, ['+19145550100']);
});
