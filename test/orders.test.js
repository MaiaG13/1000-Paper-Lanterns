import test from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { orders, products, options, settings } from '../config/database.js';
import {
  planTransition, planDetails, allowedNext, canEdit, checkAdjustment, applyAdjustment, checkTrackingNumber,
  dashboardQuery, filterOrders, statusCounts, designFields, transitionOrder, editOrder, updateOrderDetails, STATUSES
} from '../data/orders.js';
import { calculatePrice, isoDate, shopToday } from '../data/pricing.js';
import { timeline, orderView } from '../routes/orders.js';
import { InputError } from '../helpers.js';

const DAY = 86400000;
const owner = { id: new ObjectId().toString(), role: 'owner' };
const customer = { id: new ObjectId().toString(), role: 'customer' };
const now = new Date('2026-12-15T17:00:00Z');
const inDays = days => isoDate(new Date(shopToday(now).getTime() + days * DAY));
const order = (status, fields = {}) => ({ _id: new ObjectId(), status, customerId: new ObjectId(customer.id), ...fields });

function rejects(fn, status, pattern) {
  assert.throws(fn, error => error instanceof InputError && error.status === status && (!pattern || pattern.test(error.message)));
}

test('each role can only make the moves in the proposal', () => {
  const owners = Object.fromEntries(STATUSES.map(s => [s, allowedNext({ status: s }, owner)]));
  const customers = Object.fromEntries(STATUSES.map(s => [s, allowedNext({ status: s }, customer)]));
  assert.deepEqual(owners, {
    Pending: ['Accepted', 'Rejected', 'Cancelled'], Accepted: ['In Production', 'Cancelled'],
    'In Production': ['Shipped', 'Cancelled'], Shipped: ['Completed'], Completed: [], Rejected: [], Cancelled: []
  });
  assert.deepEqual(customers, {
    Pending: ['Cancelled'], Accepted: ['Cancelled'], 'In Production': [], Shipped: [], Completed: [], Rejected: [], Cancelled: []
  });
});

test('refusals explain why and use the right HTTP status', () => {
  rejects(() => planTransition(order('Pending'), customer, 'Accepted', {}, now), 403, /Only the shop owner/);
  rejects(() => planTransition(order('In Production'), customer, 'Cancelled', {}, now), 409, /Ask the shop in messages/);
  rejects(() => planTransition(order('Shipped'), owner, 'Cancelled', { note: 'x' }, now), 409, /can’t be cancelled/);
  rejects(() => planTransition(order('Accepted'), owner, 'Rejected', { note: 'x' }, now), 409, /Only pending orders/);
  rejects(() => planTransition(order('Completed'), owner, 'Shipped', {}, now), 409);
  rejects(() => planTransition(order('Pending'), owner, 'Pending', {}, now), 409, /already/);
  rejects(() => planTransition(order('Pending'), owner, 'Lost', {}, now), 400);
  rejects(() => planTransition(order('Pending'), { id: owner.id, role: 'guest' }, 'Accepted', {}, now), 403);
});

test('accepting needs a completion date from today on', () => {
  const pending = order('Pending');
  rejects(() => planTransition(pending, owner, 'Accepted', {}, now), 400, /estimated completion/);
  rejects(() => planTransition(pending, owner, 'Accepted', { estimatedCompletion: inDays(-1) }, now), 400, /past/);
  rejects(() => planTransition(pending, owner, 'Accepted', { estimatedCompletion: '2027-02-30' }, now), 400, /real date/);
  rejects(() => planTransition(pending, owner, 'Accepted', { estimatedCompletion: inDays(800) }, now), 400, /two years/);
  const { set, entry } = planTransition(pending, owner, 'Accepted', { estimatedCompletion: inDays(0) }, now);
  assert.equal(set.status, 'Accepted');
  assert.equal(isoDate(set.estimatedCompletion), inDays(0));
  assert.deepEqual(set.updatedAt, now);
  assert.equal(entry.status, 'Accepted');
  assert.equal(entry.changedByRole, 'owner');
  assert.equal(entry.changedBy.toString(), owner.id);
  assert.match(entry.note, /^Estimated completion /);
  assert.ok(entry._id instanceof ObjectId);
});

test('shipping needs a carrier and a tracking number; notes are sanitized', () => {
  const making = order('In Production');
  rejects(() => planTransition(making, owner, 'Shipped', { trackingNumber: '1Z999' }, now), 400, /carrier/);
  rejects(() => planTransition(making, owner, 'Shipped', { carrier: 'UPS' }, now), 400, /tracking/);
  rejects(() => planTransition(making, owner, 'Shipped', { carrier: 'UPS', trackingNumber: '<b>1</b>' }, now), 400);
  const { set, entry } = planTransition(making, owner, 'Shipped',
    { carrier: ' <i>UPS</i> ', trackingNumber: ' 1z999aa1 ', note: 'Packed <script>x()</script>with care' }, now);
  assert.equal(set.carrier, 'UPS');
  assert.equal(set.trackingNumber, '1Z999AA1');
  assert.equal(entry.note, 'Packed with care');
  assert.equal(checkTrackingNumber('9400 1000 0000 0000 0000 00'), '9400 1000 0000 0000 0000 00');
});

test('rejecting and owner cancelling need a reason; a customer reason is optional', () => {
  rejects(() => planTransition(order('Pending'), owner, 'Rejected', { note: '  ' }, now), 400, /reason/);
  rejects(() => planTransition(order('Accepted'), owner, 'Cancelled', {}, now), 400, /reason/);
  assert.equal(planTransition(order('Pending'), owner, 'Rejected', { note: 'No straw' }, now).entry.note, 'No straw');
  assert.equal(planTransition(order('Accepted'), customer, 'Cancelled', {}, now).entry.note, 'Cancelled by the customer.');
  assert.equal(planTransition(order('Pending'), customer, 'Cancelled', { note: 'Plans changed' }, now).entry.note, 'Plans changed');
  rejects(() => planTransition(order('Pending'), customer, 'Cancelled', { note: 'x'.repeat(501) }, now), 400);
});

test('owner corrections keep the status and are logged', () => {
  const { set, entry } = planDetails(order('In Production'), owner, { estimatedCompletion: inDays(3) }, now);
  assert.equal(set.status, undefined);
  assert.equal(entry.status, 'In Production');
  assert.match(entry.note, /Estimated completion changed/);
  assert.match(planDetails(order('Shipped'), owner, { carrier: 'USPS', trackingNumber: '94001' }, now).entry.note, /USPS 94001/);
  rejects(() => planDetails(order('Pending'), owner, {}, now), 409);
  rejects(() => planDetails(order('Accepted'), customer, { estimatedCompletion: inDays(3) }, now), 403);
});

test('only Pending orders are customer-editable and only Accepted ones owner-editable', () => {
  for (const status of STATUSES) {
    assert.equal(canEdit({ status }, customer), status === 'Pending', status);
    assert.equal(canEdit({ status }, owner), status === 'Accepted', status);
  }
});

test('adjustments are signed dollars with a reason, and the total stays at or above zero', () => {
  assert.deepEqual(checkAdjustment('', ''), { adjustment: 0, adjustmentNote: null });
  assert.deepEqual(checkAdjustment('0', 'ignored'), { adjustment: 0, adjustmentNote: null });
  assert.deepEqual(checkAdjustment('-7.50', 'Gift'), { adjustment: -7.5, adjustmentNote: 'Gift' });
  for (const bad of ['abc', '1.234', '--1', '10001', '$5']) assert.throws(() => checkAdjustment(bad, 'x'), InputError, bad);
  assert.throws(() => checkAdjustment('5', ''), /Explain/);
  const breakdown = { total: 272, adjustment: 0, adjustmentNote: null };
  assert.equal(applyAdjustment(breakdown, { adjustment: -0.1, adjustmentNote: 'x' }).total, 271.9);
  assert.equal(applyAdjustment({ total: 0.3 }, { adjustment: -0.1, adjustmentNote: 'x' }).total, 0.2);
  assert.throws(() => applyAdjustment(breakdown, { adjustment: -272.01, adjustmentNote: 'x' }), /less than/);
});

test('dashboard filters, search and sorting', () => {
  assert.deepEqual(dashboardQuery({}, 'owner'), { status: 'active', sort: 'newest', q: '' });
  assert.deepEqual(dashboardQuery({}, 'customer'), { status: 'all', sort: 'newest', q: '' });
  for (const bad of [{ status: 'Lost' }, { sort: 'price' }, { q: 'x'.repeat(61) }, { status: ['Pending'] }])
    assert.throws(() => dashboardQuery(bad), InputError);
  const at = day => new Date(Date.UTC(2026, 11, day));
  const list = [
    { orderNumber: 'PL-1', status: 'Pending', createdAt: at(3), neededBy: null, customerName: 'Ana Lee' },
    { orderNumber: 'PL-2', status: 'Shipped', createdAt: at(1), neededBy: at(20), customization: { productName: 'Large Shell' } },
    { orderNumber: 'PL-3', status: 'Completed', createdAt: at(2), neededBy: at(10) },
    { orderNumber: 'PL-4', status: 'Cancelled', createdAt: undefined }
  ];
  const numbers = query => filterOrders(list, dashboardQuery(query, 'owner')).map(o => o.orderNumber);
  assert.deepEqual(numbers({}), ['PL-1', 'PL-2']);
  assert.deepEqual(numbers({ status: 'all' }), ['PL-1', 'PL-3', 'PL-2', 'PL-4']);
  assert.deepEqual(numbers({ status: 'all', sort: 'oldest' }), ['PL-4', 'PL-2', 'PL-3', 'PL-1']);
  assert.deepEqual(numbers({ status: 'all', sort: 'neededBy' }), ['PL-3', 'PL-2', 'PL-4', 'PL-1']);
  assert.deepEqual(numbers({ status: 'Completed' }), ['PL-3']);
  assert.deepEqual(numbers({ status: 'all', q: 'ana' }), ['PL-1']);
  assert.deepEqual(numbers({ status: 'all', q: 'shell' }), ['PL-2']);
  assert.deepEqual(numbers({ status: 'all', q: 'pl-4' }), ['PL-4']);
  const counts = statusCounts(list);
  assert.equal(counts.all, 4);
  assert.equal(counts.active, 2);
  assert.equal(counts.Cancelled, 1);
});

test('the timeline shows progress and where a stopped order ended', () => {
  const at = day => new Date(Date.UTC(2026, 11, day, 15));
  const history = statuses => statuses.map((status, i) => ({ status, timestamp: at(i + 1) }));
  const states = o => timeline(o).map(step => step.status + ':' + step.state);
  assert.deepEqual(states({ status: 'In Production', statusHistory: history(['Pending', 'Accepted', 'In Production']) }),
    ['Pending:done', 'Accepted:done', 'In Production:current', 'Shipped:upcoming', 'Completed:upcoming']);
  assert.deepEqual(states({ status: 'Completed', statusHistory: [] }),
    ['Pending:done', 'Accepted:done', 'In Production:done', 'Shipped:done', 'Completed:done']);
  assert.deepEqual(states({ status: 'Cancelled', statusHistory: history(['Pending', 'Accepted', 'Cancelled']) }),
    ['Pending:done', 'Accepted:done', 'Cancelled:stopped']);
  assert.deepEqual(states({ status: 'Rejected', statusHistory: [] }), ['Pending:done', 'Rejected:stopped']);
  // An edit adds a second Pending entry; the step keeps the date it was first reached.
  const edited = timeline({ status: 'Pending', statusHistory: history(['Pending', 'Pending']) });
  assert.equal(edited[0].date, 'Dec 1, 2026');
});

test('the order page copes with partial test orders and offers the right actions', () => {
  const minimal = { _id: new ObjectId(), orderNumber: 'PL-X', status: 'Pending', customization: { productName: 'Shell' },
    priceBreakdown: { total: 95 }, statusHistory: [], messages: [] };
  const view = orderView(minimal, customer);
  assert.equal(view.total, '$95.00');
  assert.equal(view.summary, null);
  assert.ok(view.actions.cancel && view.actions.edit && !view.actions.accept);
  const ownerView = orderView({ ...minimal, status: 'Pending' }, owner).actions;
  assert.ok(ownerView.accept && ownerView.reject && !ownerView.cancel && !ownerView.edit);
  const shipped = orderView({ ...minimal, status: 'Shipped' }, owner).actions;
  assert.ok(shipped.complete && shipped.tracking && !shipped.cancel);
  assert.ok(orderView({ ...minimal, status: 'In Production' }, customer).actions.askInMessages);
  assert.equal(orderView({ ...minimal, status: 'Completed' }, customer).actions.any, false);
});

// ------------------------------------------------------------------
// The data functions against small in-memory collections (no MongoDB needed)
// ------------------------------------------------------------------

const same = (a, b) => a instanceof ObjectId || b instanceof ObjectId ? String(a) === String(b) : a === b;
function matches(doc, filter) {
  return Object.entries(filter).every(([key, condition]) => {
    const value = key.split('.').reduce((v, k) => v?.[k], doc);
    if (condition && typeof condition === 'object' && '$in' in condition) return condition.$in.some(x => same(value, x));
    return same(value, condition);
  });
}
// structuredClone would drop the ObjectId class, so copy documents by hand.
function copy(value) {
  if (value instanceof ObjectId || value instanceof Date || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(copy);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)]));
}
// Replaces a collection's methods with ones backed by an array, enough for these functions.
function memoryCollection(collection, docs) {
  const find = filter => docs.filter(doc => matches(doc, filter ?? {}));
  Object.assign(collection, {
    findOne: async filter => copy(find(filter)[0] ?? null),
    find: filter => ({ sort() { return this; }, toArray: async () => find(filter).map(copy) }),
    updateOne: async (filter, update) => {
      const [doc] = find(filter);
      if (!doc) return { matchedCount: 0 };
      Object.assign(doc, copy(update.$set));
      for (const [key, value] of Object.entries(update.$push ?? {})) (doc[key] ??= []).push(copy(value));
      return { matchedCount: 1 };
    }
  });
  return docs;
}

const option = (type, name, price) => ({ _id: new ObjectId(), type, name, price, isActive: true, allowedSizes: ['Medium'] });
const choices = [option('pattern', 'Spiral Weave', 10), option('color', 'Ivory', 0), option('color', 'Gold', 0),
  option('lighting', 'Plug-in LEDs', 8), option('addOn', 'Gift Wrap', 6)];
const [spiral, ivory, gold, plugIn, wrap] = choices.map(o => o._id.toString());
const shell = { _id: new ObjectId(), name: 'Medium Shell', style: 'Shell', size: 'Medium', basePrice: 95,
  leadTimeDays: 14, shippingPrice: 12, isActive: true };
memoryCollection(products, [shell]);
memoryCollection(settings, [{ maxColors: 4, extraColorPrice: 2.5, rushFeePercent: 20, bulkDiscountTiers: [{ minQuantity: 5, percentOff: 5 }] }]);
options.find = filter => ({ toArray: async () => choices.filter(o => filter._id.$in.some(id => same(id, o._id))) });
const address = { fullName: 'Sam Sample', street: '1 Example Way', city: 'Hoboken', state: 'NJ', zip: '07030' };
const design = { patternId: spiral, colorIds: [ivory, gold], lightingId: plugIn, addOnIds: [wrap], quantity: '2', ...address, addressId: 'new' };

async function placed(status = 'Pending') {
  const priced = await calculatePrice(shell._id, design);
  const doc = { _id: new ObjectId(), orderNumber: 'PL-T', customerId: new ObjectId(customer.id), productId: shell._id,
    status, statusHistory: [], messages: [], customization: priced.customization, priceBreakdown: priced.priceBreakdown,
    quantity: 2, shippingAddress: address, notes: '' };
  memoryCollection(orders, [doc, { ...doc, _id: new ObjectId(), customerId: new ObjectId() }]);
  return doc;
}

test('a full lifecycle saves every change to the status history', async () => {
  const doc = await placed();
  const id = doc._id.toString();
  await transitionOrder(owner, id, 'Accepted', { estimatedCompletion: inDays(10) });
  await updateOrderDetails(owner, id, { estimatedCompletion: inDays(12) });
  await transitionOrder(owner, id, 'In Production', {});
  await transitionOrder(owner, id, 'Shipped', { carrier: 'USPS', trackingNumber: '9400100000' });
  const done = await transitionOrder(owner, id, 'Completed', {});
  assert.equal(done.status, 'Completed');
  assert.equal(done.trackingNumber, '9400100000');
  assert.deepEqual(done.statusHistory.map(e => e.status), ['Accepted', 'Accepted', 'In Production', 'Shipped', 'Completed']);
  await assert.rejects(transitionOrder(customer, id, 'Cancelled', {}), { status: 409 });
});

test('customers only reach their own orders, and stale writes are refused', async () => {
  const doc = await placed();
  const [, foreign] = await orders.find({}).toArray();
  assert.equal(await transitionOrder(customer, foreign._id.toString(), 'Cancelled', {}), null);
  assert.equal(await editOrder(customer, foreign._id.toString(), design), null);
  await assert.rejects(transitionOrder(customer, doc._id.toString(), 'Accepted', { estimatedCompletion: inDays(3) }), { status: 403 });
  // Another tab accepted the order between this request's read and write.
  const updateOne = orders.updateOne;
  orders.updateOne = async () => ({ matchedCount: 0 });
  await assert.rejects(transitionOrder(customer, doc._id.toString(), 'Cancelled', {}), { status: 409, message: /just changed/ });
  orders.updateOne = updateOne;
});

test('editing a pending order re-prices it with calculatePrice', async () => {
  const doc = await placed();
  const changed = { ...design, colorIds: [ivory], quantity: '5', notes: ' Nursery <b>please</b> ' };
  const edited = await editOrder(customer, doc._id.toString(), changed);
  const expected = await calculatePrice(shell._id, changed);
  assert.deepEqual(edited.priceBreakdown, expected.priceBreakdown);
  assert.deepEqual(edited.customization, expected.customization);
  assert.equal(edited.quantity, 5);
  assert.equal(edited.notes, 'Nursery please');
  assert.equal(edited.status, 'Pending');
  assert.match(edited.statusHistory.at(-1).note, /edited by the customer\. New total \$/);
  // A customer adjustment field is ignored; only the owner can adjust prices.
  const sneaky = await editOrder(customer, doc._id.toString(), { ...design, adjustment: '-200', adjustmentNote: 'free' });
  assert.equal(sneaky.priceBreakdown.adjustment, 0);
  assert.equal(sneaky.priceBreakdown.total, (await calculatePrice(shell._id, design)).priceBreakdown.total);
  await assert.rejects(editOrder(owner, doc._id.toString(), design), { status: 409 });
});

test('the owner re-prices an accepted order with an adjustment and keeps the customer notes', async () => {
  const doc = await placed('Accepted');
  doc.notes = 'Original note';
  await assert.rejects(editOrder(customer, doc._id.toString(), design), { status: 409, message: /Ask in messages/ });
  await assert.rejects(editOrder(owner, doc._id.toString(), { ...design, adjustment: '5' }), { status: 400 });
  const edited = await editOrder(owner, doc._id.toString(), { ...design, adjustment: '-10', adjustmentNote: 'Loyal customer', notes: 'x' });
  const base = (await calculatePrice(shell._id, design)).priceBreakdown;
  assert.equal(edited.priceBreakdown.adjustment, -10);
  assert.equal(edited.priceBreakdown.adjustmentNote, 'Loyal customer');
  assert.equal(edited.priceBreakdown.total, base.total - 10);
  assert.equal(edited.notes, 'Original note');
  assert.equal(edited.statusHistory.at(-1).changedByRole, 'owner');
  assert.match(edited.statusHistory.at(-1).note, /Adjustment -\$10\.00: Loyal customer/);
});

test('an order design round-trips into the builder form', async () => {
  const doc = await placed();
  const fields = designFields(doc);
  assert.deepEqual(fields, { size: 'Medium', remote: 'No remote', patternId: spiral, lightingId: plugIn, colorIds: [ivory, gold], addOnIds: [wrap],
    quantity: '2', neededBy: '', giftMessage: '', notes: '' });
  assert.deepEqual((await calculatePrice(shell._id, fields)).priceBreakdown, doc.priceBreakdown);
});
