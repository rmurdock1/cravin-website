import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dollarsToCents, priceCart } from '@/lib/catering-pricing';

test('prices come from catering-data, not the request', () => {
  const r = priceCart([
    { id: 'jerk-chicken', size: 'full', qty: 2, priceCents: 1 },
    { id: 'cocktail-patties-dozen', size: 'single', qty: 3 },
  ]);
  assert.equal(r.total_cents, 2 * 17500 + 3 * 1700);
  assert.equal(r.rejected, 0);
  assert.deepEqual(r.lines[0], { id: 'jerk-chicken', name: 'Jerk Chicken', size: 'full', qty: 2, price_cents: 17500 });
});

test('unknown items, unavailable sizes and bad quantities are dropped', () => {
  const r = priceCart([
    { id: 'lobster', size: 'full', qty: 1 },
    { id: 'stew-peas', size: 'full', qty: 1 }, // half pan only
    { id: 'oxtail', size: 'half', qty: 0 },
    { id: 'oxtail', size: 'half', qty: 1.5 },
    { id: 'oxtail', size: 'tray', qty: 1 },
    { id: 'oxtail', size: 'half', qty: 1 },
  ]);
  assert.equal(r.lines.length, 1);
  assert.equal(r.total_cents, 18000);
  assert.equal(r.rejected, 5);
});

test('duplicate lines merge and anything that is not a list is an empty cart', () => {
  const r = priceCart([
    { id: 'plantains', size: 'half', qty: 1 },
    { id: 'plantains', size: 'half', qty: 2 },
  ]);
  assert.equal(r.lines.length, 1);
  assert.equal(r.lines[0].qty, 3);
  assert.deepEqual(priceCart({ id: 'oxtail' }), { lines: [], total_cents: 0, rejected: 0 });
  assert.deepEqual(priceCart(null), { lines: [], total_cents: 0, rejected: 0 });
});

test('dollar strings convert to cents', () => {
  assert.equal(dollarsToCents('699.00'), 69900);
  assert.equal(dollarsToCents('$1,234.5'), 123450);
  assert.equal(dollarsToCents(''), null);
  assert.equal(dollarsToCents('abc'), null);
});
