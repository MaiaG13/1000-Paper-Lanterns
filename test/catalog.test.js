import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogQuery } from '../data/products.js';
import { InputError } from '../helpers.js';

test('catalog combines active status, style, size and inclusive price bounds', () => {
  assert.deepEqual(catalogQuery({ style: 'Shell', size: 'Medium', minPrice: 0, maxPrice: '95.00', isActive: false }).filter,
    { isActive: true, style: 'Shell', size: 'Medium', basePrice: { $gte: 0, $lte: 95 } });
  assert.deepEqual(catalogQuery({ q: '  ', maxPrice: '0' }).filter, { isActive: true, basePrice: { $lte: 0 } });
});

test('search treats pattern characters as literal text', () => {
  const [name, description] = catalogQuery({ q: ' A+B. ' }).filter.$or;
  assert.match('a+b. lantern', name.name);
  assert.match('A+B.', description.description);
  assert.doesNotMatch('AABx', name.name);
});

test('rejects invalid filters and duplicate query parameters', () => {
  for (const query of [{ style: '<bad>' }, { size: ['Medium'] }, { q: ['a', 'b'] },
    { sort: '__proto__' }, { sort: 'constructor' }, { minPrice: -1 }, { maxPrice: '1.234' },
    { minPrice: '20', maxPrice: '10' }, { q: 'a'.repeat(81) }]) {
    assert.throws(() => catalogQuery(query), InputError);
  }
});

test('sorts have deterministic tie breakers', () => {
  assert.deepEqual(catalogQuery({ sort: 'desc' }).order, { basePrice: -1, name: 1, _id: 1 });
  assert.deepEqual(catalogQuery({ sort: 'rating' }).order, { averageRating: -1, reviewCount: -1, name: 1, _id: 1 });
});
