import assert from 'node:assert/strict';
import { options, settings, orders } from '../config/database.js';
import { ObjectId } from 'mongodb';
import { placeOrder } from '../data/checkout.js';
import { calculatePrice, getBuilderOptions } from '../data/pricing.js';

export async function checkOwnerOptions(request, product) {
  const path = '/owner/options';
  const form = { type: 'pattern', name: product.style, description: 'A diagonal weave',
    allowedSizes: 'Medium', price: '5.25' };
  await request(path + '/new?type=pattern', 200);
  await request(path + '/new', 403, { ...form, _csrf: 'invalid' });
  assert.match(await request(path + '/new', 400, { ...form, price: '-1' }), /Use a nonnegative dollar amount/);
  assert.equal(await options.countDocuments(), 0);
  await settings.insertOne({ maxColors: 3, extraColorPrice: 2, rushFeePercent: 10, bulkDiscountTiers: [] });
  for (const type of ['color', 'lighting', 'addOn']) {
    await request(path + '/new', 303, { ...form, type, name: type, price: '0' });
  }
  assert.match(await request(path, 200), /No active choice for Small, Medium, Large, Extra Large/);
  await request(path + '/new', 303, form);
  assert.match(await request(path, 200), /No active choice for Small, Large, Extra Large/);
  const ids = Object.fromEntries((await options.find().toArray()).map(o => [o.type, o._id.toString()]));
  const item = path + '/' + ids.pattern;
  assert.match(await request(item + '/edit', 200), /value="Medium" checked/);
  assert.match(await request('/builder/' + product._id, 200), /A diagonal weave/);
  const design = { quantity: '1', patternId: ids.pattern, lightingId: ids.lighting, colorIds: [ids.color] };
  const quote = () => calculatePrice(product._id, design);
  const customer = { id: new ObjectId().toString(), role: 'customer' };
  const checkout = () => placeOrder(customer, product._id, {
    ...design, fullName: 'Sam Sample', street: '1 Example Way', city: 'Hoboken', state: 'NJ', zip: '07030'
  });
  const placed = await checkout();
  const initial = await quote();
  assert.equal(initial.priceBreakdown.unitPrice, product.basePrice);
  await request(item + '/edit', 303, { ...form, allowedSizes: 'Small' });
  await assert.rejects(quote, /not available for medium/i);
  await request(item + '/deactivate', 303, {});
  await request(item + '/edit', 303, { ...form, price: '8', isActive: 'true', allowedSizes: ['Medium', 'Large'] });
  assert.equal((await getBuilderOptions('Medium')).pattern.length, 0);
  await assert.rejects(quote, /Choose an available style/);
  await assert.rejects(checkout, /Choose an available style/);
  assert.equal(await orders.countDocuments(), 1);
  await request(item + '/restore', 303, {});
  assert.equal((await quote()).priceBreakdown.unitPrice, product.basePrice);
  assert.equal((await getBuilderOptions('Large')).pattern[0].available, true);
  const original = await orders.findOne({ _id: placed._id });
  assert.equal(original.customization.pattern.price, 5.25);
  assert.equal(original.priceBreakdown.unitPrice, product.basePrice);
}
