import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessKeyFromName, groupByBusiness, workDomain } from './catering-business';

test('company names match despite case, punctuation and suffixes', () => {
  assert.equal(businessKeyFromName('Common Cause New York, Inc.'), 'common cause new york');
  assert.equal(businessKeyFromName('common cause new york'), 'common cause new york');
  assert.equal(businessKeyFromName('The Acme Co.'), 'acme');
  assert.equal(businessKeyFromName('Smith & Sons LLC'), 'smith and sons');
  assert.equal(businessKeyFromName('  '), null);
  assert.equal(businessKeyFromName(null), null);
});

test('personal email domains never count as a business', () => {
  assert.equal(workDomain('jane@gmail.com'), null);
  assert.equal(workDomain('jane@CommonCause.org'), 'commoncause.org');
  assert.equal(workDomain(null), null);
});

test('contacts group by company, then by shared work domain', () => {
  const c = (id: string, company: string | null, email: string | null) => ({ id, full_name: id, company, email });
  const groups = groupByBusiness([
    c('a', 'Common Cause New York', 'a@commoncause.org'),
    c('b', 'Common Cause New York, Inc.', 'b@gmail.com'),
    c('c', null, 'c@commoncause.org'), // joins via the shared domain
    c('d', null, 'd@westchesterlaw.com'), // domain-only business
    c('e', null, 'e@gmail.com'), // no business
  ]);
  const cc = groups.find((g) => g.key === 'common cause new york');
  assert.ok(cc);
  assert.deepEqual(cc.contacts.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(cc.name, 'Common Cause New York');
  const law = groups.find((g) => g.key === '@westchesterlaw.com');
  assert.equal(law?.basis, 'domain');
  assert.equal(groups.length, 2);
});
