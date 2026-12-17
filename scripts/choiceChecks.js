import assert from 'node:assert/strict';
import { options, orders, products } from '../config/database.js';
import { upgradeChoices } from '../data/lanternChoices.js';
import { getBuilderOptions } from '../data/pricing.js';

export async function checkChoiceUpgrade() {
  const before = await orders.find().sort({ _id: 1 }).toArray();
  const originalSizes = ['Small', 'Medium', 'Large'];
  const old = await options.insertOne({ type: 'pattern', name: 'Spiral Weave', price: 10,
    isActive: true, allowedSizes: originalSizes });
  const light = await options.insertOne({ type: 'lighting', name: 'Battery LEDs', price: 0,
    isActive: true, allowedSizes: originalSizes });
  const product = await products.insertOne({ name: 'Small Nightlight', style: 'Nightlight', size: 'Small',
    basePrice: 38, reviews: [], images: ['/public/images/Nightlight.svg'] });
  await upgradeChoices();
  await upgradeChoices();
  const converted = await products.findOne({ _id: product.insertedId });
  assert.equal(converted.style, 'Hanging');
  assert.equal(converted.basePrice, 38);
  assert.equal((await options.findOne({ _id: old.insertedId })).isActive, false);
  const xl = await getBuilderOptions('Extra Large');
  assert.deepEqual(xl.pattern.filter(o => o.available).map(o => o.name), ['Shell']);
  assert.deepEqual(xl.pattern.find(o => o.name === 'Shell').allowedSizes, ['Medium']);
  assert.ok(xl.lighting.find(o => o._id.equals(light.insertedId)).available);
  assert.deepEqual(await orders.find().sort({ _id: 1 }).toArray(), before);
}
