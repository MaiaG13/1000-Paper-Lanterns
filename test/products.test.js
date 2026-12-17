import test from 'node:test';
import assert from 'node:assert/strict';
import { productFields } from '../data/products.js';
import { InputError } from '../helpers.js';

const form = {
  name: '  Paper & light ', description: '<b>Woven</b><script>bad()</script>',
  style: 'Shell', size: 'Medium', basePrice: '95.25', shippingPrice: '0', leadTimeDays: '14'
};

test('product fields sanitize text and exclude protected properties', () => {
  const result = productFields({ ...form, reviews: [], isActive: false, images: ['bad'], averageRating: 5 });
  assert.deepEqual(result, {
    name: 'Paper & light', description: 'Woven', style: 'Shell', size: 'Medium',
    basePrice: 95.25, shippingPrice: 0, leadTimeDays: 14
  });
});

test('reject invalid products before saving', () => {
  for (const invalid of [{ name: ' ' }, { description: '<script>x</script>' }, { size: '<bad>' },
    { style: ['Shell'] }, { basePrice: '0' }, { basePrice: '0.001' }, { shippingPrice: -1 },
    { leadTimeDays: 0 }, { leadTimeDays: '2.5' }, { leadTimeDays: 366 }]) {
    assert.throws(() => productFields({ ...form, ...invalid }), InputError);
  }
});

test('catalog accepts the four lantern styles and Extra Large', () => {
  for (const style of ['Hanging', 'Shell', 'Pointsettia', 'Flower']) {
    const product = productFields({ ...form, size: 'Extra Large', style });
    assert.equal(product.size, 'Extra Large');
    assert.equal(product.style, style);
  }
});
