import { ObjectId } from 'mongodb';
import { orders } from '../config/database.js';
import { checkId, checkMessage, InputError, sanitizeText } from '../helpers.js';
import { orderScope } from './orders.js';

const closedStatuses = ['Completed', 'Cancelled', 'Rejected'];
export const threadClosed = order => closedStatuses.includes(order.status);
export const unreadCount = (order, user) =>
  order.messages.filter(m => !m.isRead && m.senderRole !== user.role).length;

const scope = (user, id) => ({ ...orderScope(user), _id: checkId(id) });

export async function unreadCounts(user) {
  const incoming = { senderRole: { $ne: user.role }, isRead: false };
  const rows = await orders.aggregate([
    { $match: { ...orderScope(user), messages: { $elemMatch: incoming } } },
    { $unwind: '$messages' },
    { $match: { 'messages.senderRole': incoming.senderRole, 'messages.isRead': false } },
    { $group: { _id: '$_id', count: { $sum: 1 } } }
  ]).toArray();
  return {
    total: rows.reduce((sum, row) => sum + row.count, 0),
    counts: Object.fromEntries(rows.map(row => [row._id.toString(), row.count]))
  };
}

export function buildMessage(user, text) {
  return checkMessage({
    _id: new ObjectId(), senderId: checkId(user.id), senderRole: user.role,
    text: sanitizeText(text, 2000), sentAt: new Date(), isRead: false
  });
}

export async function sendMessage(user, id, text) {
  const filter = scope(user, id);
  const message = buildMessage(user, text);
  // Check access and status in the same write so a concurrent closure wins.
  const result = await orders.updateOne({ ...filter, status: { $nin: closedStatuses } }, {
    $push: { messages: message }, $set: { updatedAt: message.sentAt }
  });
  if (result.matchedCount) return message;
  if (!await orders.findOne(filter, { projection: { _id: 1 } })) return null;
  const error = new InputError('This order is closed. You can still read the conversation.');
  error.status = 409;
  throw error;
}

export async function markRead(user, id, ids) {
  const values = Array.isArray(ids) ? ids : [ids];
  if (!values.length || values.length > 100) throw new InputError('Select 1 to 100 messages.');
  // A message arriving after the page loaded must remain unread.
  const result = await orders.updateOne(scope(user, id), {
    $set: { 'messages.$[incoming].isRead': true }
  }, { arrayFilters: [{
    'incoming._id': { $in: values.map(checkId) }, 'incoming.senderRole': { $ne: user.role }, 'incoming.isRead': false
  }] });
  return result.matchedCount === 1;
}
