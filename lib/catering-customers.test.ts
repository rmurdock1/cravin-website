import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEmail, normalizePhone, pickCustomer } from '@/lib/catering-customers';

test('emails are lowercased and validated', () => {
  assert.equal(normalizeEmail('  Jane.Doe@Example.COM '), 'jane.doe@example.com');
  assert.equal(normalizeEmail('not-an-email'), null);
  assert.equal(normalizeEmail(null), null);
});

test('US phone numbers become E.164', () => {
  assert.equal(normalizePhone('(914) 432-7776'), '+19144327776');
  assert.equal(normalizePhone('1-914-432-7776'), '+19144327776');
  assert.equal(normalizePhone('+44 20 7946 0958'), '+442079460958');
  assert.equal(normalizePhone('555-1234'), null);
  assert.equal(normalizePhone(''), null);
});

const a = { id: 'a', email: 'a@x.com', phone: '+19140000000', company: null };
const phoneOnly = { id: 'p', email: null, phone: '+19140000000', company: null };

test('email match wins', () => {
  assert.equal(pickCustomer({ email: 'a@x.com', phone: null }, a, []), a);
});

test('a new email on a shared phone is a new customer, unless that phone record has no email', () => {
  assert.equal(pickCustomer({ email: 'b@x.com', phone: '+19140000000' }, null, [a]), null);
  assert.equal(pickCustomer({ email: 'b@x.com', phone: '+19140000000' }, null, [a, phoneOnly]), phoneOnly);
});

test('a phone-only lead matches any customer on that number', () => {
  assert.equal(pickCustomer({ email: null, phone: '+19140000000' }, null, [a]), a);
  assert.equal(pickCustomer({ email: null, phone: null }, null, [a]), null);
});
