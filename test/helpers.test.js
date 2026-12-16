import test from 'node:test';
import assert from 'node:assert/strict';
import { checkId, checkDate, checkInteger, checkEmail, checkPrice, checkAddress, sanitizeText } from '../helpers.js';
import { validateReview } from '../data/reviews.js';
import { threadClosed, unreadCount } from '../data/messages.js';
import { orderScope } from '../data/orders.js';

test('IDs and customer scope', () => {
  const id = 'a'.repeat(24);
  assert.equal(orderScope({ role: 'customer', id }).customerId.toString(), id);
  assert.throws(() => checkId({ $ne: null }));
});
test('numeric form fields', () => {
  assert.equal(checkPrice('2.50'), 2.5);
  for (const value of ['', null, -1, '3.141', [], '2e4']) assert.throws(() => checkPrice(value));
  assert.throws(() => checkInteger(false));
});
test('dates and email', () => {
  assert.equal(checkEmail(' A@B.co '), 'a@b.co');
  assert.throws(() => checkEmail('a@'));
  assert.throws(() => checkDate('2026-02-29'));
  assert.equal(checkDate('2028-02-29').getUTCDate(), 29);
});
test('address validation accepts ZIP+4 and US territories', () => {
  const address = checkAddress({
    _id: 'a'.repeat(24), label: 'Home', fullName: 'Zoë O’Brien', street: '1 Main St',
    city: 'San Juan', state: 'PR', zip: '00901-1234', isDefault: true
  });
  assert.equal(address.state, 'PR');
  assert.equal(address.zip, '00901-1234');
});
test('plain text and reviews', () => {
  assert.equal(sanitizeText('<script>x()</script><b>Paper & light</b>'), 'Paper & light');
  assert.throws(() => validateReview({ rating: 6, comment: 'test' }));
  assert.throws(() => sanitizeText('<img onerror="x">'));
});
test('threads', () => {
  assert.equal(threadClosed({ status: 'Rejected' }), true);
  assert.equal(unreadCount({ messages: [{ senderRole: 'owner', isRead: false }] }, { role: 'owner' }), 0);
});

test('model validation options work alongside string form inputs', () => {
  assert.equal(checkPrice(-2, 'adjustment', { allowNegative: true }), -2);
  assert.throws(() => checkPrice(-2, 'shipping'));
  const date = new Date('2026-12-15T00:00:00Z');
  assert.equal(checkDate(date, 'createdAt'), date);
  assert.equal(checkDate(null, 'neededBy', { allowNull: true }), null);
  assert.throws(() => checkDate(new Date(NaN), 'createdAt'));
});
