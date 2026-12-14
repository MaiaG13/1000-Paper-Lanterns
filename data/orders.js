import { orders } from '../config/database.js';
import { checkId } from '../helpers.js';

export function orderScope(user) {
  return user.role === 'owner' ? {} : { customerId: checkId(user.id) };
}
export const listOrders = user => orders.find(orderScope(user)).sort({ createdAt: -1 }).toArray();
export const getOrder = (user, id) => orders.findOne({ ...orderScope(user), _id: checkId(id) });
// TODO createOrder(customerId, design), transitionOrder(user, id, status, details).
