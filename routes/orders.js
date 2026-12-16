import { Router } from 'express';
import { listOrders, getOrder } from '../data/orders.js';
import messages, { conversation } from './messages.js';
import { unreadCount } from '../data/messages.js';

const router = Router();
router.use(messages);
router.get('/', async (req, res) => {
  const user = req.session.user;
  const orders = await listOrders(user);
  res.render('orders', { title: res.locals.owner ? 'Shop orders' : 'My orders',
    orders: orders.map(order => ({ ...order, unread: unreadCount(order, user) })) });
});
router.get('/:id', async (req, res, next) => {
  const order = await getOrder(req.session.user, req.params.id);
  if (!order) return next();
  res.render('order', { title: order.orderNumber, order, ...conversation(order, req.session.user) });
});
export default router;
