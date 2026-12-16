import test from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { buildMessage, unreadCount, threadClosed } from '../data/messages.js';
import { InputError } from '../helpers.js';

const user = { id: new ObjectId().toString(), role: 'customer' };
test('messages bind sender identity and remove markup', () => {
  const message = buildMessage(user, '  <b>Gold</b><script>bad()</script> please ');
  assert.equal(message.text, 'Gold please');
  assert.equal(message.senderId.toString(), user.id);
  assert.equal(message.senderRole, 'customer');
  assert.equal(message.isRead, false);
  assert.ok(message.sentAt instanceof Date);
  for (const value of [null, ' ', '<img src=x>', ['text'], 'a'.repeat(2001)]) {
    assert.throws(() => buildMessage(user, value), InputError);
  }
});

test('only incoming unread messages count, including in closed orders', () => {
  const order = { messages: [
    { senderRole: 'customer', isRead: false }, { senderRole: 'owner', isRead: true },
    { senderRole: 'owner', isRead: false }, { senderRole: 'owner', isRead: false }
  ] };
  assert.equal(unreadCount(order, user), 2);
  assert.equal(unreadCount(order, { role: 'owner' }), 1);
  for (const status of ['Pending', 'Accepted', 'In Production', 'Shipped']) assert.equal(threadClosed({ status }), false);
  for (const status of ['Completed', 'Rejected', 'Cancelled']) assert.equal(threadClosed({ status }), true);
});
