import test from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { normalizeDesign, priceDesign, shopToday, calculatePrice } from '../data/pricing.js';
import { products, options, settings } from '../config/database.js';

const today = new Date('2026-12-15T00:00:00Z');
const day = n => new Date(today.getTime() + n * 86400000).toISOString().slice(0, 10);
const option = (type, name, price, allowedSizes = ['Small', 'Medium', 'Large']) =>
  ({ _id: new ObjectId(), type, name, price, allowedSizes, isActive: true });

const shellStyle = option('pattern', 'Shell', 0);
const plugIn = option('lighting', 'Plug-in LEDs', 10);
const battery = option('lighting', 'Battery LEDs', 0);
const wrap = option('addOn', 'Gift Wrap', 6);
const all = [shellStyle, plugIn, battery, wrap];

const shell = { _id: new ObjectId(), name: 'Medium Shell', style: 'Shell', size: 'Medium',
  basePrice: 95, leadTimeDays: 14, shippingPrice: 12 };
const small = { ...shell, name: 'Small Nightlight', style: 'Nightlight', size: 'Small', basePrice: 38 };
const shop = { maxColors: 4, extraColorPrice: 2.5, rushFeePercent: 20,
  bulkDiscountTiers: [{ minQuantity: 10, percentOff: 10 }, { minQuantity: 5, percentOff: 5 }] };

const design = (overrides = {}) => normalizeDesign({
  patternId: shellStyle._id.toString(),
  lightingId: plugIn._id.toString(), 
  addOnIds: wrap._id.toString(), 
  quantity: '2', 
  ...overrides
});
const price = (overrides, product = shell, options = all) =>
  priceDesign(product, options, shop, design(overrides), today);

test('two Medium Shell lanterns with USB lighting and gift wrap total $246', () => {
  const { priceBreakdown, customization } = price();

  assert.deepEqual(priceBreakdown, {
    basePrice: 95,
    optionsTotal: 16,
    colorCharge: 0,
    unitPrice: 111,
    subtotal: 222,
    bulkDiscount: 0,
    rushFee: 0,
    shipping: 24,
    adjustment: 0,
    adjustmentNote: null,
    total: 246
  });
  assert.equal(customization.productName, 'Medium Shell');
  assert.equal(customization.style, 'Shell');
  assert.equal(customization.pattern.name, 'Shell');
});

test('the highest bulk tier reached applies', () => {
  assert.equal(price({ quantity: 4 }).priceBreakdown.bulkDiscount, 0);
  const five = price({ quantity: 5 });
  assert.equal(five.priceBreakdown.bulkDiscount, 27.75);
  assert.equal(five.priceBreakdown.total, 587.25);
  const ten = price({ quantity: 10 });
  assert.equal(ten.quote.bulkPercent, 10);
  assert.equal(ten.priceBreakdown.bulkDiscount, 111);
});

test('a needed-by date inside the lead time adds the rush fee', () => {
  const rushed = price({ neededBy: day(7) });
  assert.equal(rushed.quote.rush, true);
  assert.equal(rushed.priceBreakdown.rushFee, 44.40);
  assert.equal(rushed.priceBreakdown.total, 290.40);
  const relaxed = price({ neededBy: day(14) });
  assert.equal(relaxed.quote.rush, false);
  assert.equal(relaxed.priceBreakdown.rushFee, 0);
  assert.equal(relaxed.quote.standardDate, day(14));
  assert.throws(() => price({ neededBy: day(0) }), /after today/);
  assert.throws(() => price({ neededBy: '2026-02-30' }), /real date/);
});

test('rush fee applies before the bulk discount', () => {
  const { priceBreakdown } = price({ quantity: 5, neededBy: day(3) });
  assert.equal(priceBreakdown.subtotal, 555);
  assert.equal(priceBreakdown.bulkDiscount, 27.75);
  assert.equal(priceBreakdown.rushFee, 111);
  assert.equal(priceBreakdown.total, 698.25);
});

test('options must match the type and size and be active', () => {
  const restrictedOptions = all.map(option =>option === plugIn ? { ...option, allowedSizes: ['Small'] } : option);
  assert.throws(() => price({}, shell, restrictedOptions),/Plug-in LEDs is not available for medium lanterns/);
  assert.throws(() => price({ patternId: battery._id.toString() }),/not a style choice/);
  assert.throws(() => price({}, shell, all.filter(option => option !== wrap)),/no longer available/);
  const inactiveOptions = all.map(option =>option === plugIn ? { ...option, isActive: false } : option);
  assert.throws(() => price({}, shell, inactiveOptions),/no longer available/);
});

test('form input is normalized and checked', () => {
  const wrapId = wrap._id.toString();
  const noAddOns = design({ addOnIds: undefined });
  assert.deepEqual(noAddOns.addOnIds, []);
  const oneAddOn = design({ addOnIds: wrapId });
  assert.deepEqual(oneAddOn.addOnIds, [wrap._id]);
  const twoAddOns = design({ addOnIds: [wrapId, wrapId] });
  assert.deepEqual(twoAddOns.addOnIds, [wrap._id]);
  for (const quantity of ['0', '101', '1.5', 'two', -3]) assert.throws(() => design({ quantity }), /Quantity/);
  assert.throws(() => design({ patternId: '' }), /Choose a style/);
  assert.throws(() => design({ lightingId: { $ne: null } }), /lighting/);
  assert.equal(design({ giftMessage: '  <b>Happy</b> anniversary ' }).giftMessage, 'Happy anniversary');
  assert.equal(design({ giftMessage: '   ' }).giftMessage, '');
  assert.throws(() => design({ giftMessage: 'x'.repeat(201) }), /at most 200/);
});

test('money stays exact in cents', () => {
  const odd = { ...shell, basePrice: 33.33, shippingPrice: 0 };
  const { priceBreakdown } = price({addOnIds: [], quantity: '3'}, odd);
  assert.equal(priceBreakdown.unitPrice, 43.33);
  assert.equal(priceBreakdown.subtotal, 129.99);
  assert.equal(priceBreakdown.total, 129.99);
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

test('selecting Small prices and returns the Small Shell listing', async t => {
  const smallShell = {
    ...shell,
    _id: new ObjectId(),
    name: 'Small Shell',
    size: 'Small',
    basePrice: 38
  };
  t.mock.method(products, 'findOne', async filter => {
    if (filter._id?.equals(shell._id)) return shell;
    if (filter.style === 'Shell' && filter.size === 'Small') return smallShell;
    return null;
  });
  t.mock.method(options, 'find', () => ({toArray: async () => all}));
  t.mock.method(settings, 'findOne', async () => shop);

  const result = await calculatePrice(shell._id, {
    size: 'Small',
    patternId: shellStyle._id.toString(),
    lightingId: battery._id.toString()
  }, { now: today });

  assert.ok(result.product._id.equals(smallShell._id));
  assert.equal(result.customization.size, 'Small');
  assert.equal(result.priceBreakdown.basePrice, 38);
});

test('invalid sizes are rejected', () => {
  for (const size of ['Custom', '', null, ['Small', 'Large']])
  {
    assert.throws(() => design({ size }));
  }
});
