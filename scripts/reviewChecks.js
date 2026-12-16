import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { orders, products } from '../config/database.js';

export async function checkReviews({ request, customer, published, base, cookie, token, png }) {
  const productId = published._id;
  const publicPath = '/products/' + productId;
  const product = () => products.findOne({ _id: productId });
  const order = { productId, customerId: customer._id, quantity: 1, status: 'Pending',
    customization: { productName: published.name }, priceBreakdown: { total: 98 }, statusHistory: [], messages: [] };
  const makeOrder = async (orderNumber, fields) =>
    (await orders.insertOne({ ...order, orderNumber, ...fields })).insertedId;
  const id = await makeOrder('PL-R1', {});
  const path = '/orders/' + id;
  const url = path + '/reviews';
  const foreign = '/orders/' + await makeOrder('PL-R2', { customerId: new ObjectId(), status: 'Completed' }) + '/reviews';
  const form = { rating: '5', comment: 'Beautiful!', userId: new ObjectId().toString(), reviewerName: 'Fake',
    productId: new ObjectId().toString(), photos: '/private' };
  assert.doesNotMatch(await request(path, 200), /review-editor/);
  await request(url, 403, form);
  await request(foreign, 404, form);
  await orders.updateOne({ _id: id }, { $set: { status: 'Completed' } });
  assert.match(await request(path, 200), /review-editor/);
  await request(url, 403, { ...form, _csrf: 'bad' });
  await request(url, 400, { ...form, rating: '6' });
  const submit = () => fetch(base + url, { method: 'POST', headers: { cookie, Accept: 'application/json' },
    body: new URLSearchParams({ ...form, _csrf: token }) });
  const attempts = await Promise.all([submit(), submit()]);
  assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409]);
  const [review] = (await product()).reviews;
  assert.equal(review.reviewerName, 'New U.');
  assert.deepEqual(review.userId, customer._id);
  assert.deepEqual(review.photos, []);
  const edit = url + '/' + review._id + '/edit';
  const remove = url + '/' + review._id + '/delete';
  await request(foreign + '/' + review._id + '/edit', 404, form);
  await request(foreign + '/' + review._id + '/delete', 404, {});
  const second = '/orders/' + await makeOrder('PL-R3', { status: 'Completed' }) + '/reviews';
  await request(second + '/' + review._id + '/delete', 409, {});
  await request(second, 303, { ...form, rating: '2' });
  assert.equal((await product()).averageRating, 3.5);
  assert.equal((await product()).reviewCount, 2);

  async function upload(bytes) {
    const body = new FormData();
    body.append('rating', '4');
    body.append('comment', '$literal <b>gold</b>');
    body.append('photos', new Blob([bytes], { type: 'image/png' }), 'lamp.png');
    return fetch(base + edit, { method: 'POST', headers: { cookie, Accept: 'application/json', 'X-CSRF-Token': token }, body });
  }
  assert.equal((await upload('invalid')).status, 400);
  assert.equal((await upload(png)).status, 200);
  const current = async () => (await product()).reviews.find(r => r._id.equals(review._id));
  const [photo] = (await current()).photos;
  assert.match(photo, /^\/public\/uploads\/reviews\/[a-f0-9-]+\.png$/);
  assert.equal((await current()).comment, '$literal gold');
  assert.equal((await product()).averageRating, 3);
  assert.ok((await request(publicPath, 200)).includes(photo));
  assert.match(await request(path, 200), /Confirm deletion/);
  await request(edit, 303, form);
  assert.deepEqual((await current()).photos, [photo]);
  assert.equal((await upload(png)).status, 200);
  const [replacement] = (await current()).photos;
  assert.notEqual(replacement, photo);
  await request(photo, 404);
  await request(edit, 303, { ...form, removePhotos: 'yes' });
  await request(replacement, 404);
  assert.deepEqual((await current()).photos, []);
  assert.equal((await upload(png)).status, 200);
  const [last] = (await current()).photos;
  await request(remove, 303, {});
  await request(last, 404);
  assert.equal((await product()).averageRating, 2);
  const remaining = (await product()).reviews[0];
  await request(second + '/' + remaining._id + '/delete', 303, {});
  assert.equal((await product()).reviewCount, 0);
  assert.equal((await product()).averageRating, 0);
}
