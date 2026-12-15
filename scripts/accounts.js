// Use a fresh database for this run. Never reset the team's collections.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import bcrypt from 'bcryptjs';

const url = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017';
if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url))
  throw new Error('Account checks require a local MongoDB server.');
const database = 'paper_lanterns_accounts_' + randomUUID();
process.env.DB_NAME = database;
const { app } = await import('../app.js');
const { connectDatabase, closeDatabase, users } = await import('../config/database.js');
const { getAddress } = await import('../data/users.js');
const server = app.listen(0, '127.0.0.1');

try {
  await once(server, 'listening');
  await connectDatabase();
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  let token = '';
  async function request(path, status, fields, json = false) {
    const response = await fetch(base + path, {
      method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { cookie, Accept: json ? 'application/json' : 'text/html' },
      body: fields && new URLSearchParams({ _csrf: token, ...fields })
    });
    assert.equal(response.status, status, path + ' returned ' + response.status);
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const body = await response.text();
    token = body.match(/name="csrf-token" content="([a-f0-9]+)"/)?.[1] || token;
    return body;
  }

  await request('/missing', 404);
  await request('/profile', 302);
  await request('/owner/settings', 302);
  await request('/signup', 200);
  const guest = cookie;
  const password = 'LanternDemo42!';
  const signup = { firstName: 'New', lastName: 'User', email: 'New@example.com',
    password, confirmPassword: password, role: 'owner' };
  await request('/signup', 403, { ...signup, _csrf: '' });
  await request('/signup', 400, { ...signup, confirmPassword: 'mismatch' });
  await request('/signup', 302, signup);
  assert.notEqual(cookie, guest);
  const customer = await users.findOne({ email: 'new@example.com' });
  assert.equal(customer.role, 'customer');
  assert.equal(customer.password, undefined);
  assert.ok(await bcrypt.compare(password, customer.hashedPassword));
  const profile = await request('/profile', 200);
  assert.ok(!profile.includes(customer.hashedPassword));
  await request('/owner/products', 403);
  await request('/logout', 403, { _csrf: 'bad' });

  const path = '/profile/addresses';
  const home = { fullName: 'New User', label: 'Home', street: '1 Main St',
    city: 'Hoboken', state: 'nj', zip: '07030' };
  const addresses = async () => (await users.findOne({ _id: customer._id })).addresses;
  const invalid = await request(path, 400, { ...home, zip: 'abc' }, true);
  assert.match(JSON.parse(invalid).error, /ZIP/);
  const escaped = await request(path, 400, { ...home, label: '<b>test</b>' });
  assert.ok(escaped.includes('&lt;b&gt;test&lt;/b&gt;'));
  assert.deepEqual(JSON.parse(await request(path, 200, home, true)), { saved: true });
  const [first] = await addresses();
  assert.equal(first.isDefault, true);
  assert.equal(first.state, 'NJ');
  const item = path + '/' + first._id;
  await request(path, 303, { ...home, label: 'Work', isDefault: 'on' });
  assert.deepEqual((await addresses()).map(a => a.isDefault), [false, true]);
  await request(item + '/default', 303, {});
  assert.deepEqual((await addresses()).map(a => a.isDefault), [true, false]);
  await request(item, 303, { ...home, street: '2 Main St' });
  assert.equal((await getAddress(customer._id, first._id)).street, '2 Main St');
  await request(path + '/bad/edit', 400);
  const previous = cookie;
  await request('/logout', 302, {});
  cookie = previous;
  await request('/profile', 302);
  await request('/signup', 200);
  await request('/signup', 409, { ...signup, email: 'new@example.com' });
  await request('/login', 401, { email: signup.email, password: 'incorrect' });
  await request('/signup', 302, { ...signup, email: 'another@example.com' });
  await request('/profile', 200);
  await request(item + '/edit', 404);
  await request(item, 404, home);
  await request(item + '/delete', 404, {});
  await request(item + '/default', 404, {});
  assert.equal((await addresses()).length, 2);
  await request('/logout', 302, {});
  await request('/login', 200);
  await request('/login', 302, { email: signup.email, password });
  await request('/profile', 200);
  await request(item + '/delete', 303, {});
  const remaining = await addresses();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].isDefault, true);

  await users.updateOne({ _id: customer._id }, { $set: { role: 'owner' } });
  await request('/owner/options', 200);
  await users.updateOne({ _id: customer._id }, { $set: { role: 'customer' } });
  await request('/owner/options', 403);
  await users.deleteOne({ _id: customer._id });
  await request('/profile', 401);
  await request('/profile', 302);
  console.log('Account checks passed');
} finally {
  server.close();
  await closeDatabase();
  const cleanup = new MongoClient(url, { serverSelectionTimeoutMS: 3000 });
  try { await cleanup.db(database).dropDatabase(); } finally { await cleanup.close(); }
}
