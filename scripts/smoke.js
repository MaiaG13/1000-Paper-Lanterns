import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../app.js';
import { closeDatabase, products, orders } from '../config/database.js';

const server = app.listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  async function page(path, expected) {
    const response = await fetch(base + path, { headers: { cookie }, redirect: 'manual' });
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), expected);
  }
  const product = await products.findOne({ style: 'Shell' });
  const order = await orders.findOne({ status: 'In Production' });
  await page('/products?q=shell', /Medium Shell/);
  await page('/products/' + product._id, /Sam S\./);
  await page('/builder/' + product._id, /Spiral Weave/);
  for (const role of ['customer', 'owner']) {
    const form = await fetch(base + '/login');
    const guest = form.headers.get('set-cookie').split(';')[0];
    const token = (await form.text()).match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const response = await fetch(base + '/login', { method: 'POST', redirect: 'manual',
      headers: { cookie: guest },
      body: new URLSearchParams({ _csrf: token, email: role + '@example.com', password: 'LanternDemo42!' }) });
    assert.equal(response.status, 302);
    cookie = response.headers.get('set-cookie').split(';')[0];
    await page('/orders', /PL-1042/);
    await page('/orders/' + order._id, /pale gold/);
    const admin = await fetch(base + '/owner/products', { headers: { cookie } });
    assert.equal(admin.status, role === 'owner' ? 200 : 403);
  }
  console.log('Smoke checks passed');
} finally {
  server.close();
  await closeDatabase();
}
