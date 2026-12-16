import assert from 'node:assert/strict';
import { settings, options, orders } from '../config/database.js';
import { calculatePrice } from '../data/pricing.js';
import { createOption } from '../data/customizationOptions.js';

// Use the product and saved order from the preceding owner option checks.
export async function checkOwnerSettings(request, product) {
  const path = '/owner/settings';
  const before = await settings.findOne({});
  const original = await orders.findOne({});
  const input = { maxColors: '2', extraColorPrice: '3.50', rushFeePercent: '25',
    minQuantity: ['10', '5'], percentOff: ['20', '10'] };
  assert.match(await request(path, 200), /Shop settings/);
  await request(path, 403, { ...input, _csrf: 'wrong' });
  const draft = await request(path, 200, { ...input, action: 'add' });
  assert.equal(draft.split('</form>').find(part => part.includes('id="shop-settings"')).match(/name="minQuantity"/g).length, 3);
  const removed = await request(path, 200, { ...input, action: 'remove-0' });
  assert.doesNotMatch(removed, /name="minQuantity"[^>]*value="10"/);
  assert.match(await request(path, 400, { ...input, minQuantity: ['5', '5'] }), /different minimum quantities/);
  await request(path, 400, { ...input, percentOff: '1' });
  assert.deepEqual(await settings.findOne({}), before);

  await request(path, 303, input);
  const saved = await settings.findOne({});
  assert.equal(await settings.countDocuments(), 1);
  assert.deepEqual(saved._id, before._id);
  assert.ok(saved.updatedAt instanceof Date);
  assert.deepEqual(saved.bulkDiscountTiers, [{ minQuantity: 5, percentOff: 10 }, { minQuantity: 10, percentOff: 20 }]);
  assert.match(await request('/builder/' + product._id, 200), /20% off 10 or more/);

  const color = await createOption({ name: 'Blue', description: 'Ocean', type: 'color', allowedSizes: 'Medium', price: 0 });
  const getId = async type => (await options.findOne({ type }))._id.toString();
  const design = { patternId: await getId('pattern'), lightingId: await getId('lighting'),
    colorIds: [await getId('color'), color.toString()], quantity: '10', neededBy: '2026-03-02' };
  const quote = () => calculatePrice(product._id, design, { now: new Date('2026-03-01T17:00:00Z') });
  const { priceBreakdown: price } = await quote();
  assert.equal(price.colorCharge, 3.5);
  assert.equal(price.subtotal, 1065);
  assert.equal(price.bulkDiscount, 213);
  assert.equal(price.rushFee, 213);
  assert.equal(price.total, 1185);

  await request(path, 303, { ...input, minQuantity: '5', percentOff: '10' });
  assert.equal((await quote()).priceBreakdown.bulkDiscount, 106.5);
  await request(path, 303, { maxColors: '1', extraColorPrice: '0', rushFeePercent: '0' });
  assert.deepEqual((await settings.findOne({})).bulkDiscountTiers, []);
  await assert.rejects(quote, /up to 1/);
  assert.deepEqual(await orders.findOne({ _id: original._id }), original);
}
