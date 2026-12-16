import test from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { normalizeDesign, priceDesign, shopToday } from '../data/pricing.js';

const today = new Date('2026-12-15T00:00:00Z');
const day = n => new Date(today.getTime() + n * 86400000).toISOString().slice(0, 10);
const option = (type, name, price, allowedSizes = ['Small', 'Medium', 'Large']) =>
  ({ _id: new ObjectId(), type, name, price, allowedSizes, isActive: true });

const spiral = option('pattern', 'Spiral Weave', 10, ['Medium', 'Large']);
const classic = option('pattern', 'Classic Weave', 0);
const ivory = option('color', 'Ivory', 0);
const glass = option('color', 'Sea Glass', 0);
const gold = option('color', 'Gold', 0);
const plugIn = option('lighting', 'Plug-in LEDs', 8);
const battery = option('lighting', 'Battery LEDs', 0);
const wrap = option('addOn', 'Gift Wrap', 6);
const stand = option('addOn', 'Stand', 12, ['Small', 'Medium']);
const all = [spiral, classic, ivory, glass, gold, plugIn, battery, wrap, stand];

const shell = { _id: new ObjectId(), name: 'Medium Shell', style: 'Shell', size: 'Medium',
  basePrice: 95, leadTimeDays: 14, shippingPrice: 12 };
const small = { ...shell, name: 'Small Nightlight', style: 'Nightlight', size: 'Small', basePrice: 38 };
const shop = { maxColors: 4, extraColorPrice: 2.5, rushFeePercent: 20,
  bulkDiscountTiers: [{ minQuantity: 10, percentOff: 10 }, { minQuantity: 5, percentOff: 5 }] };

const design = (overrides = {}) => normalizeDesign({
  patternId: spiral._id.toString(), colorIds: [ivory, glass, gold].map(o => o._id.toString()),
  lightingId: plugIn._id.toString(), addOnIds: wrap._id.toString(), quantity: '2', ...overrides
});
const price = (overrides, product = shell, options = all) =>
  priceDesign(product, options, shop, design(overrides), today);

test('the proposal example totals $272 for two', () => {
  const { priceBreakdown, customization } = price();
  assert.deepEqual(priceBreakdown, { basePrice: 95, optionsTotal: 24, colorCharge: 5, unitPrice: 124,
    subtotal: 248, bulkDiscount: 0, rushFee: 0, shipping: 24, adjustment: 0, adjustmentNote: null, total: 272 });
  assert.equal(customization.productName, 'Medium Shell');
  assert.deepEqual(customization.colors.map(c => c.name), ['Ivory', 'Sea Glass', 'Gold']);
  assert.deepEqual(customization.addOns, [{ optionId: wrap._id, name: 'Gift Wrap', price: 6 }]);
});

test('the highest bulk tier reached applies', () => {
  assert.equal(price({ quantity: 4 }).priceBreakdown.bulkDiscount, 0);
  const five = price({ quantity: 5 });
  assert.equal(five.priceBreakdown.bulkDiscount, 31);
  assert.equal(five.priceBreakdown.total, 620 - 31 + 60);
  const ten = price({ quantity: 10 });
  assert.equal(ten.quote.bulkPercent, 10);
  assert.equal(ten.priceBreakdown.bulkDiscount, 124);
});

test('a needed-by date inside the lead time adds the rush fee', () => {
  const rushed = price({ neededBy: day(7) });
  assert.equal(rushed.quote.rush, true);
  assert.equal(rushed.priceBreakdown.rushFee, 49.6);
  assert.equal(rushed.priceBreakdown.total, 248 + 49.6 + 24);
  const relaxed = price({ neededBy: day(14) });
  assert.equal(relaxed.quote.rush, false);
  assert.equal(relaxed.priceBreakdown.rushFee, 0);
  assert.equal(relaxed.quote.standardDate, day(14));
  assert.throws(() => price({ neededBy: day(0) }), /after today/);
  assert.throws(() => price({ neededBy: '2026-02-30' }), /real date/);
});

test('rush fee applies before the bulk discount', () => {
  const { priceBreakdown } = price({ quantity: 5, neededBy: day(3) });
  assert.equal(priceBreakdown.subtotal, 620);
  assert.equal(priceBreakdown.bulkDiscount, 31);
  assert.equal(priceBreakdown.rushFee, 124);
  assert.equal(priceBreakdown.total, 773);
});

test('options must fit the size, type and limits', () => {
  assert.throws(() => price({}, small), /Spiral Weave is not available for small lanterns/);
  assert.throws(() => price({ patternId: ivory._id.toString() }), /not a style choice/);
  assert.throws(() => price({}, shell, all.filter(o => o !== wrap)), /no longer available/);
  assert.throws(() => price({}, shell, all.map(o => o === gold ? { ...o, isActive: false } : o)), /no longer available/);
  assert.throws(() => price({ colorIds: [] }), /at least one color/);
  const five = [ivory, glass, gold, option('color', 'Blue', 0), option('color', 'Red', 0)];
  assert.throws(() => price({ colorIds: five.map(o => o._id.toString()) }, shell, [...all, ...five]), /up to 4 colors/);
});

test('form input is normalized and checked', () => {
  const single = design({ colorIds: ivory._id.toString(), addOnIds: undefined });
  assert.equal(single.colorIds.length, 1);
  assert.deepEqual(single.addOnIds, []);
  assert.equal(design({ colorIds: [ivory, ivory].map(o => o._id.toString()) }).colorIds.length, 1);
  for (const quantity of ['0', '101', '1.5', 'two', -3]) assert.throws(() => design({ quantity }), /Quantity/);
  assert.throws(() => design({ patternId: '' }), /Choose a style/);
  assert.throws(() => design({ lightingId: { $ne: null } }), /lighting/);
  assert.equal(design({ giftMessage: '  <b>Happy</b> anniversary ' }).giftMessage, 'Happy anniversary');
  assert.equal(design({ giftMessage: '   ' }).giftMessage, '');
  assert.throws(() => design({ giftMessage: 'x'.repeat(201) }), /at most 200/);
});

test('money stays exact in cents', () => {
  const odd = { ...shell, basePrice: 33.33, shippingPrice: 0 };
  const { priceBreakdown } = priceDesign(odd, all, { ...shop, extraColorPrice: 0.1 },
    design({ addOnIds: [], quantity: '3', colorIds: [ivory._id.toString(), glass._id.toString()] }), today);
  assert.equal(priceBreakdown.unitPrice, 51.43);
  assert.equal(priceBreakdown.subtotal, 154.29);
  assert.equal(priceBreakdown.total, 154.29);
});

test('today is the shop date in New York', () => {
  assert.equal(shopToday(new Date('2026-12-16T03:00:00Z')).toISOString(), '2026-12-15T00:00:00.000Z');
});

test('remote choice is recorded without changing any price', () => {
  const included = price({ remote: 'Remote' });
  const without = price({ remote: 'No remote' });
  assert.equal(included.customization.remote, 'Remote');
  assert.equal(without.customization.remote, 'No remote');
  assert.deepEqual(included.priceBreakdown, without.priceBreakdown);
  assert.equal(price().customization.remote, 'No remote');
  assert.throws(() => design({ remote: ['Remote', 'No remote'] }), /Choose Remote/);
  assert.throws(() => design({ remote: 'paid' }), /Choose Remote/);
});

test('customers can select any size without changing the listing or its base price', () => {
  const sizes = ['Small', 'Medium', 'Large', 'Extra Large'];
  const choices = all.map(item => ({ ...item, allowedSizes: sizes }));
  for (const size of sizes) {
    const result = price({ size }, shell, choices);
    assert.equal(result.customization.size, size);
    assert.deepEqual(result.priceBreakdown, price().priceBreakdown);
  }
  assert.equal(shell.size, 'Medium');
  for (const size of ['Custom', '', null, ['Small', 'Large']]) assert.throws(() => design({ size }));
});

test('option compatibility follows the chosen size instead of the listing default', () => {
  assert.throws(() => price({ size: 'Small' }, shell), /not available for small/);
  assert.equal(price({ size: 'Medium' }, small).customization.size, 'Medium');
});
