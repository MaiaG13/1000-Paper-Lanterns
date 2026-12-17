// Use a fresh database for this run. Never reset the team's collections.
import assert from 'node:assert/strict';
import { unlink } from 'node:fs/promises';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import bcrypt from 'bcryptjs';

const url = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017';
if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url))
  throw new Error('Account checks require a local MongoDB server.');
const database = 'paper_lanterns_accounts_' + randomUUID();
process.env.DB_NAME = database;
const { checkReviews } = await import('./reviewChecks.js');
const { checkMessages } = await import('./messageChecks.js');
const { checkWorkflow } = await import('./workflowChecks.js');
const { checkOwnerSettings } = await import('./settingsChecks.js');
const { checkOwnerOptions } = await import('./optionChecks.js');
const { app } = await import('../app.js');
const { connectDatabase, closeDatabase, users, products } = await import('../config/database.js');
const { getAddress } = await import('../data/users.js');
const server = app.listen(0, '127.0.0.1');

try {
  await once(server, 'listening');
  await connectDatabase();
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  let token = '';
  async function request(path, status, fields, json = false) {
    const bodyFields = new URLSearchParams({ _csrf: token });
    for (const [name, value] of Object.entries(fields ?? {})) {
      if (Array.isArray(value)) {
        for (const entry of value) bodyFields.append(name, entry);
      } else bodyFields.set(name, value);
    }
    const response = await fetch(base + path, {
      method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { cookie, Accept: json ? 'application/json' : 'text/html' },
      body: fields && bodyFields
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
  await request('/owner/products/new', 403, {});
  await request('/owner/options/new', 403, {});
  await request('/owner/settings', 403);
  await request('/owner/settings', 403, {});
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
  const inventory = '/owner/products';
  await request(inventory + '/new', 200);
  const listing = { name: 'Gold lantern', description: 'A gold shell', style: 'Shell',
    size: 'Medium', basePrice: '95', shippingPrice: '12', leadTimeDays: '14' };
  await request(inventory + '/new', 403, { ...listing, _csrf: 'wrong' });
  assert.match(await request(inventory + '/new', 400, { ...listing, basePrice: '-1' }), /Gold lantern/);
  assert.equal(await products.countDocuments(), 0);
  await request(inventory + '/new', 303, listing);
  const published = await products.findOne({ name: listing.name });
  await checkOwnerOptions(request, published);
  await checkOwnerSettings(request, published);
  const editPath = inventory + '/' + published._id;
  const publicPath = '/products/' + published._id;
  assert.match(await request(inventory, 200), /Confirm archive/);
  assert.match(await request(editPath + '/edit', 200),  /<input\b[^>]*\bname="size"[^>]*\bvalue="Medium"/);
  await request(publicPath, 200);
  await request(editPath + '/archive', 303, {});
  await request(publicPath, 404);
  await request('/builder/' + published._id, 404);
  assert.doesNotMatch(await request('/products', 200), /Gold lantern/);
  await request(editPath + '/edit', 303, { ...listing, basePrice: '98', isActive: 'true', reviews: 'invalid' });
  await request(publicPath, 404);
  await request(editPath + '/restore', 303, {});
  const updated = await products.findOne({ _id: published._id });
  assert.equal(updated.basePrice, 98);
  assert.deepEqual(updated.reviews, []);
  assert.deepEqual(updated.createdAt, published.createdAt);
  await request(publicPath, 200);
  const upload = async bytes => {
    const form = new FormData();
    for (const [key, value] of Object.entries(listing)) form.set(key, value);
    form.append('photos', new Blob([bytes], { type: 'image/png' }), 'sample.png');
    return fetch(base + editPath + '/edit', {
      method: 'POST', headers: { cookie, 'X-CSRF-Token': token }, body: form
    });
  };
  assert.equal((await upload('invalid')).status, 400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  assert.equal((await upload(png)).status, 200);
  const photo = (await products.findOne({ _id: published._id })).images[0];
  assert.match(photo, /^\/public\/uploads\/products\/[a-f0-9-]{36}\.png$/);
  try {
    assert.ok((await request(publicPath, 200)).includes('src="' + photo + '"'));
    assert.deepEqual(Buffer.from(await (await fetch(base + photo)).arrayBuffer()), png);
    await request(editPath + '/edit', 303, { ...listing, artwork: 'yes' });
    assert.deepEqual((await products.findOne({ _id: published._id })).images, ['/public/images/Shell.svg']);
  } finally {
    await unlink(photo.slice(1));
  }
  await users.updateOne({ _id: customer._id }, { $set: { role: 'customer' } });
  await request('/owner/options', 403);
  await checkMessages(base, customer, password);
  await checkReviews({ request, customer, published, base, cookie, token, png });
  const { checkChoiceUpgrade } = await import('./choiceChecks.js');
  await checkChoiceUpgrade();
  await checkWorkflow(base, customer, password, published);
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
