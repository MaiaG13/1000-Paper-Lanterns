import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { orders, users } from '../config/database.js';

// Runs inside the account suite's disposable database.
export async function checkMessages(base, customer, password) {
  const owner = { ...customer, _id: new ObjectId(), role: 'owner', email: 'messaging-owner@example.com' };
  await users.insertOne(owner);
  const order = {
    customerId: customer._id, orderNumber: 'PL-CHAT', status: 'Pending', messages: [],
    quantity: 1, customization: { productName: 'Shell' }, priceBreakdown: { total: 95 }, statusHistory: []
  };
  const { insertedId: id } = await orders.insertOne(order);
  const other = await orders.insertOne({ ...order, _id: new ObjectId(), customerId: new ObjectId(),
    orderNumber: 'PL-OTHER', messages: [{ _id: new ObjectId(), senderRole: 'owner', isRead: false, text: 'Private' }] });
  const path = '/orders/' + id;
  const url = path + '/messages';
  const foreign = '/orders/' + other.insertedId + '/messages';
  const csrf = html => html.match(/name="csrf-token" content="([a-f0-9]+)"/)[1];

  async function login(email) {
    const form = await fetch(base + '/login');
    const response = await fetch(base + '/login', {
      method: 'POST', redirect: 'manual', headers: { cookie: form.headers.get('set-cookie').split(';')[0] },
      body: new URLSearchParams({ email, password, _csrf: csrf(await form.text()) })
    });
    assert.equal(response.status, 302);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const token = csrf(await (await fetch(base + path, { headers: { cookie } })).text());
    return async (route, status = 200, data, key = token) => {
      const result = await fetch(base + route, {
        headers: { cookie, Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-Token': key },
        method: data ? 'POST' : 'GET', body: JSON.stringify(data)
      });
      assert.equal(result.status, status, route + ' returned ' + result.status);
      return result.headers.get('content-type')?.includes('application/json') ? result.json() : result.text();
    };
  }

  const buyer = await login(customer.email);
  const seller = await login(owner.email);
  const counts = '/orders/unread';
  assert.equal((await buyer(counts)).total, 0);
  await buyer(foreign, 404);
  await buyer(foreign, 404, { text: 'Forbidden' });
  await buyer(foreign + '/read', 404, { ids: [new ObjectId().toString()] });
  await buyer(url, 403, { text: 'Forbidden' }, 'invalid');
  await buyer(url, 400, { text: ' ' });
  const first = await buyer(url, 201, { text: 'Please use <b>blue</b>', senderRole: 'owner', isRead: true });
  assert.equal((await buyer(counts)).total, 0);
  assert.equal((await seller(counts)).counts[id], 1);
  assert.match(await seller(url), /Please use blue/);
  assert.match(await seller('/orders'), /1 unread/);
  await buyer(url + '/read', 204, { ids: [first.id] });
  assert.equal((await seller(counts)).total, 1);
  const second = await buyer(url, 201, { text: 'And gold' });
  const updates = await seller(url + '?after=' + first.id);
  assert.match(updates, /And gold/);
  assert.doesNotMatch(updates, /Please use blue/);
  await seller(url + '/read', 204, { ids: [first.id] });
  assert.equal((await seller(counts)).total, 1);
  await seller(url + '/read', 204, { ids: [second.id] });
  assert.equal((await seller(counts)).total, 0);
  const reply = await seller(url, 201, { text: 'Of course!' });
  assert.equal((await buyer(counts)).total, 1);
  for (const status of ['Completed', 'Cancelled', 'Rejected']) {
    await orders.updateOne({ _id: id }, { $set: { status } });
    await buyer(url, 409, { text: 'Too late' });
    await seller(url, 409, { text: 'Too late' });
    assert.match(await buyer(url), /data-closed="true"/);
    assert.doesNotMatch(await buyer(path), /Send message/);
  }
  await buyer(url + '/read', 204, { ids: [reply.id] });
  assert.equal((await buyer(counts)).total, 0);
  assert.equal((await orders.findOne({ _id: id })).messages.length, 3);
}
