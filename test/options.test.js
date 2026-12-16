import test from 'node:test';
import assert from 'node:assert/strict';
import { optionFields } from '../data/customizationOptions.js';
import { InputError } from '../helpers.js';

const form = { type: 'pattern', name: ' Diamond ', description: '<b>Woven</b>',
  allowedSizes: ['Small', 'Medium'], price: '4.25' };

test('option edits normalize fields and exclude protected values', () => {
  assert.deepEqual(optionFields({ ...form, isActive: false, createdAt: 'bad', _id: 'bad' }), {
    type: 'pattern', name: 'Diamond', description: 'Woven', price: 4.25, allowedSizes: ['Small', 'Medium']
  });
});

test('each builder category supports a single eligible size', () => {
  for (const type of ['pattern', 'color', 'lighting', 'addOn']) {
    const fields = optionFields({ ...form, type, price: '0', allowedSizes: 'Large' });
    assert.deepEqual(fields.allowedSizes, ['Large']);
    assert.equal(fields.type, type);
  }
});

test('reject invalid prices, categories, text and sizes', () => {
  for (const invalid of [{ type: 'color' }, { type: 'size' }, { price: '-1' }, { price: '0.005' },
    { name: ' ' }, { description: '<script>x</script>' }, { allowedSizes: [] }, { allowedSizes: undefined },
    { allowedSizes: ['Medium', 'Medium'] }, { allowedSizes: 'Custom' }]) {
    assert.throws(() => optionFields({ ...form, ...invalid }), InputError);
  }
});
