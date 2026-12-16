import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { orders, users } from '../config/database.js';
import { placeOrder } from '../data/checkout.js';
import { calculatePrice, getBuilderOptions, isoDate, shopToday } from '../data/pricing.js';

// Order workflow over HTTP: dashboards, status rules, edits, access checks and CSRF.
// Runs inside the account suite's disposable database (npm run test:accounts).
export async function checkWorkflow(base, customer, password, product) {
  const owner = { ...customer, _id: new ObjectId(), role: 'owner', email: 'workflow-owner@example.com' };
  await users.insertOne(owner);
  const groups = await getBuilderOptions(product.size);
  const pick = type => groups[type].find(option => option.available)._id.toString();
  const design = { patternId: pick('pattern'), lightingId: pick('lighting'), colorIds: [pick('color')], quantity: '1' };
  const addressId = (await users.findOne({ _id: customer._id })).addresses[0]._id.toString();
  const buyer = { id: customer._id.toString(), role: 'customer' };
  const place = async () => (await placeOrder(buyer, product._id, { ...design, addressId }))._id.toString();
  const id = await place();
  const spare = await place();
  const { insertedId: foreignId } = await orders.insertOne({
    ...(await orders.findOne({ _id: new ObjectId(id) })), _id: new ObjectId(), customerId: new ObjectId(), orderNumber: 'PL-FOREIGN'
  });
  const foreign = '/orders/' + foreignId;
  const path = '/orders/' + id;
  const soon = isoDate(new Date(shopToday().getTime() + 7 * 86400000));
  const csrf = html => html.match(/name="csrf-token" content="([a-f0-9]+)"/)[1];

  async function login(email) {
    const form = await fetch(base + '/login');
    const response = await fetch(base + '/login', {
      method: 'POST', redirect: 'manual', headers: { cookie: form.headers.get('set-cookie').split(';')[0] },
      body: new URLSearchParams({ email, password, _csrf: csrf(await form.text()) })
    });
    assert.equal(response.status, 302);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const token = csrf(await (await fetch(base + '/orders', { headers: { cookie } })).text());
    // Sends a form like the browser. json: true sends it like orders.js (AJAX) does.
    return async (route, status, fields, { json = false, key = token, headers = {} } = {}) => {
      const body = fields && new URLSearchParams();
      for (const [name, value] of Object.entries(fields ?? {})) {
        for (const entry of [].concat(value)) body.append(name, entry);
      }
      const response = await fetch(base + route, {
        method: fields ? 'POST' : 'GET', redirect: 'manual', body,
        headers: { cookie, 'X-CSRF-Token': key, Accept: json ? 'application/json' : 'text/html', ...headers }
      });
      assert.equal(response.status, status, route + ' returned ' + response.status);
      const type = response.headers.get('content-type') ?? '';
      if (type.includes('json')) return response.json();
      return response.status === 303 ? response.headers.get('location') : response.text();
    };
  }
  const current = async () => orders.findOne({ _id: new ObjectId(id) });

  const sam = await login(customer.email);
  const shop = await login(owner.email);

  // Dashboards and filters
  const mine = await sam('/orders', 200);
  assert.match(mine, /Active orders/);
  assert.ok(mine.includes((await current()).orderNumber));
  assert.doesNotMatch(mine, /PL-FOREIGN/);
  await sam('/orders?status=Lost', 400);
  const none = await sam('/orders?status=Cancelled', 200, undefined, { headers: { 'X-Orders-Results': '1' } });
  assert.doesNotMatch(none, /<html|PL-/);
  const queue = await shop('/orders?q=FOREIGN&status=all', 200, undefined, { headers: { 'X-Orders-Results': '1' } });
  assert.match(queue, /PL-FOREIGN/);
  assert.match(await shop('/orders', 200), new RegExp(customer.firstName + ' ' + customer.lastName));

  // Access: other customers' orders don't exist for this customer; owner actions are refused.
  await sam(foreign, 404);
  await sam(foreign + '/edit', 404);
  await sam(foreign + '/status', 404, { status: 'Cancelled' }, { json: true });
  await sam(foreign + '/again', 404);
  await sam(path + '/status', 403, { status: 'Accepted', estimatedCompletion: soon }, { json: true });
  await sam(path + '/details', 403, { estimatedCompletion: soon }, { json: true });
  await sam(path + '/status', 403, { status: 'Cancelled' }, { key: 'invalid' });
  await shop(path + '/again', 403);

  // A pending order: the customer edits it and the price is recalculated on the server.
  assert.match(await sam(path + '/edit', 200), new RegExp('action="' + path + '/edit"'));
  await sam(path + '/edit', 400, { ...design, addressId, quantity: '0' });
  const edited = { ...design, addressId, quantity: '3', total: '1', notes: 'Three, please' };
  assert.equal(await sam(path + '/edit', 303, edited), path + '?done=edited#workflow');
  const repriced = await calculatePrice(product._id, edited);
  assert.equal((await current()).quantity, 3);
  assert.deepEqual((await current()).priceBreakdown, repriced.priceBreakdown);
  await shop(path + '/edit', 409);

  // The owner accepts; the customer can no longer edit but can still cancel.
  const missing = await shop(path + '/status', 400, { status: 'Accepted' }, { json: true });
  assert.match(missing.error, /estimated completion/);
  const accepted = await shop(path + '/status', 200, { status: 'Accepted', estimatedCompletion: soon }, { json: true });
  assert.equal(accepted.status, 'Accepted');
  assert.match(accepted.html, /Start production/);
  assert.doesNotMatch(accepted.html, /<html/);
  await sam(path + '/edit', 409);
  await sam(path + '/edit', 409, edited);
  assert.match(await sam(path, 200), /Confirm cancellation/);

  // The owner applies a requested change with a price adjustment.
  assert.match(await shop(path + '/edit', 200), /name="adjustment"/);
  await shop(path + '/edit', 400, { ...design, addressId, adjustment: '-5' });
  await shop(path + '/edit', 303, { ...design, addressId, quantity: '2', adjustment: '-5', adjustmentNote: 'Repeat customer' });
  const adjusted = (await current()).priceBreakdown;
  assert.equal(adjusted.adjustment, -5);
  assert.equal(adjusted.total, (await calculatePrice(product._id, { ...design, quantity: '2' })).priceBreakdown.total - 5);
  assert.equal((await current()).notes, 'Three, please');

  // Production, shipping and completion, with and without JavaScript.
  assert.equal(await shop(path + '/status', 303, { status: 'In Production' }), path + '?done=In%20Production#workflow');
  assert.match(await shop(path + '?done=In%20Production', 200), /Order marked In Production/);
  const late = await sam(path + '/status', 409, { status: 'Cancelled' }, { json: true });
  assert.match(late.error, /Ask the shop in messages/);
  await shop(path + '/status', 400, { status: 'Shipped', carrier: 'UPS' }, { json: true });
  await shop(path + '/status', 200, { status: 'Shipped', carrier: 'UPS', trackingNumber: '1z999aa1' }, { json: true });
  await shop(path + '/details', 200, { carrier: 'USPS', trackingNumber: '9400100000' }, { json: true });
  assert.equal((await current()).trackingNumber, '9400100000');
  assert.match(await sam('/orders', 200), /USPS 9400100000/);
  await shop(path + '/status', 409, { status: 'Cancelled', note: 'Too late' }, { json: true });
  const done = await shop(path + '/status', 200, { status: 'Completed' }, { json: true });
  assert.equal(done.closed, true);
  await shop(path + '/messages', 409, { text: 'Thanks!' }, { json: true });
  const history = (await current()).statusHistory.map(entry => entry.status);
  assert.deepEqual(history, ['Pending', 'Pending', 'Accepted', 'Accepted', 'In Production', 'Shipped', 'Shipped', 'Completed']);

  // Order again opens the normal checkout builder with the same design.
  const again = await sam(path + '/again', 200);
  assert.ok(again.includes('action="/builder/' + product._id + '/order"'));
  assert.match(again, new RegExp('value="' + design.patternId + '"[^>]*\\schecked'));

  // The customer cancels the other pending order without JavaScript.
  await sam('/orders/' + spare + '/status', 303, { status: 'Cancelled', note: 'Ordered by mistake' });
  const cancelled = await orders.findOne({ _id: new ObjectId(spare) });
  assert.equal(cancelled.status, 'Cancelled');
  assert.equal(cancelled.statusHistory.at(-1).note, 'Ordered by mistake');
  assert.equal(cancelled.statusHistory.at(-1).changedByRole, 'customer');

  await orders.deleteOne({ _id: foreignId });
  await users.deleteOne({ _id: owner._id });
}
