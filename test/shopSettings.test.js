import test from 'node:test';
import assert from 'node:assert/strict';
import { settingsFields, MAX_QUANTITY } from '../data/shopSettings.js';
import { InputError } from '../helpers.js';

const form = { maxColors: '4', extraColorPrice: '2.50', rushFeePercent: '12.5', bulkDiscountTiers: [] };

test('settings accept form values and sort tiers numerically without persisting extra fields', () => {
  const result = settingsFields({ ...form, _id: 'bad', updatedAt: 'bad', bulkDiscountTiers: [
    { minQuantity: '10', percentOff: '10.25' }, { minQuantity: '2', percentOff: '5' }
  ] });
  assert.deepEqual(result, { maxColors: 4, extraColorPrice: 2.5, rushFeePercent: 12.5,
    bulkDiscountTiers: [{ minQuantity: 2, percentOff: 5 }, { minQuantity: 10, percentOff: 10.25 }] });
});

test('a shop can disable extra fees and bulk discounts', () => {
  const fields = { maxColors: 1, extraColorPrice: 0, rushFeePercent: 0, bulkDiscountTiers: [] };
  assert.deepEqual(settingsFields(fields), fields);
});

test('invalid shop fields and incomplete or duplicate tiers are rejected', () => {
  for (const invalid of [{ maxColors: 0 }, { maxColors: '2.1' }, { extraColorPrice: '-1' },
    { extraColorPrice: '1.005' }, { rushFeePercent: 101 }, { rushFeePercent: '' }, { rushFeePercent: [10] },
    { bulkDiscountTiers: null }, { bulkDiscountTiers: [{ minQuantity: 5 }] },
    { bulkDiscountTiers: [{ minQuantity: 0, percentOff: 10 }] },
    { bulkDiscountTiers: [{ minQuantity: MAX_QUANTITY + 1, percentOff: 10 }] },
    { bulkDiscountTiers: [{ minQuantity: 2, percentOff: 101 }] },
    { bulkDiscountTiers: [{ minQuantity: 5, percentOff: 1 }, { minQuantity: '05', percentOff: 10 }] }]) {
    assert.throws(() => settingsFields({ ...form, ...invalid }), InputError);
  }
});
