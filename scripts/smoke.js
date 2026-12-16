import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../app.js';
import { closeDatabase, products, orders, options } from '../config/database.js';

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
  const ids = Object.fromEntries((await options.find().toArray()).map(o => [o.name, o._id.toString()]));
  const design = { size: 'Extra Large', patternId: ids['Shell'], colorIds: [ids.Ivory, ids['Sea Glass'], ids.Gold],
    lightingId: ids['Plug-in LEDs'], addOnIds: [ids['Gift Wrap']], quantity: '2' };

  // Builder: a live quote, then a real order for customers; owners are refused.
  async function checkout(role) {
    const html = await (await fetch(base + '/builder/' + product._id, { headers: { cookie } })).text();
    assert.doesNotMatch(html, /name="addressId"[^>]*data-sizes/);
    const token = html.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const quote = await fetch(base + '/builder/' + product._id + '/quote', { method: 'POST',
      headers: { cookie, 'X-CSRF-Token': token, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(design) });
    assert.equal((await quote.json()).summary.total, 252, 'quote total');
    const form = new URLSearchParams({ _csrf: token, patternId: design.patternId, size: design.size, remote: 'Remote', lightingId: design.lightingId,
      quantity: '2', addressId: html.match(/name="addressId" value="([a-f0-9]{24})"/)?.[1] ?? 'new' });
    for (const id of design.colorIds) form.append('colorIds', id);
    form.append('addOnIds', design.addOnIds[0]);
    const placed = await fetch(base + '/builder/' + product._id + '/order', { method: 'POST',
      redirect: 'manual', headers: { cookie }, body: form });
    if (role === 'owner') return assert.equal(placed.status, 403, 'owner order');
    assert.equal(placed.status, 303, 'order placed');
    await page(placed.headers.get('location'), /PL-\d{5}[\s\S]*Extra Large · Shell · Remote[\s\S]*\$252\.00/);
  }
  for (const listing of await products.find({ isActive: true }).toArray()) {
    const view = await (await fetch(base + '/builder/' + listing._id)).text();
    for (const size of ['Small', 'Medium', 'Large', 'Extra Large']) {
      assert.ok(view.includes('name="size" value="' + size + '"'));
    }
    assert.ok(view.includes('name="size" value="' + listing.size + '" checked'));
  }
  const order = await orders.findOne({ status: 'In Production' });
  await page('/products?q=shell', /Medium Shell/);
  await page('/products?size=Extra%20Large', /value="Extra Large" selected/);
  await page('/products?style=Shell&size=Medium&minPrice=95&maxPrice=95', /value="Shell" selected[\s\S]*1 lantern</);
  await page('/products?maxPrice=0', /No lanterns match/);
  await page('/products?sort=asc', /Small Hanging[\s\S]*Medium Shell[\s\S]*Large Flower/);
  await page('/products?sort=desc', /Large Flower[\s\S]*Medium Shell[\s\S]*Small Hanging/);
  const fragment = await fetch(base + '/products?q=bedside', { headers: { 'X-Catalog-Results': '1' } });
  const cards = await fragment.text();
  assert.match(cards, /Small Hanging/);
  assert.doesNotMatch(cards, /<html|Medium Shell/);
  assert.equal((await fetch(base + '/products?minPrice=5&maxPrice=1')).status, 400);
  const detail = await fetch(base + '/products/' + product._id);
  assert.equal(detail.status, 200);
  const html = await detail.text();
  assert.match(html, /Sam S\./);
  assert.match(html, /Shipping per lantern<\/dt><dd>\$12\.00/);
  assert.match(html, /14 days/);
  assert.ok(html.includes('href="/builder/' + product._id + '"'));
  const builder = await (await fetch(base + '/builder/' + product._id)).text();
  for (const choice of ['Hanging', 'Shell', 'Pointsettia', 'Flower', 'Remote', 'No remote'])
    assert.ok(builder.includes('>' + choice + '<'), choice);
  assert.doesNotMatch(builder, /Spiral Weave|Classic Weave/);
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
    const completedPath = '/orders/' + product.reviews[0].orderId;
    const completed = await (await fetch(base + completedPath, { headers: { cookie } })).text();
    if (role === 'customer') {
      assert.match(completed, /Save review/);
      await page('/products/' + product._id, /Manage your review/);
    } else {
      assert.doesNotMatch(completed, /review-editor/);
      const csrf = completed.match(/name="csrf-token" content="([a-f0-9]+)"/)[1];
      const denied = await fetch(base + completedPath + '/reviews/' + product.reviews[0]._id + '/delete', {
        method: 'POST', headers: { cookie, 'X-CSRF-Token': csrf }
      });
      assert.equal(denied.status, 403);
    }
    await checkout(role);
    const admin = await fetch(base + '/owner/products', { headers: { cookie } });
    assert.equal(admin.status, role === 'owner' ? 200 : 403);
  }
  console.log('Smoke checks passed');
} finally {
  server.close();
  await closeDatabase();
}
