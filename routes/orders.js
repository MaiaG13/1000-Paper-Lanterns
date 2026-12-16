import { Router } from 'express';
import { listOrders, getOrder } from '../data/orders.js';
import messages, { conversation } from './messages.js';
import { unreadCount } from '../data/messages.js';
import reviews from './reviews.js';
import { reviewForOrder } from '../data/reviews.js';

const router = Router();
router.use(reviews);
const notices = new Map([['created', 'Review published'], ['updated', 'Review updated'], ['deleted', 'Review deleted']]);
router.use(messages);
router.get('/', async (req, res) => {
  const user = req.session.user;
  const orders = await listOrders(user);
  res.render('orders', { title: res.locals.owner ? 'Shop orders' : 'My orders',
    orders: orders.map(order => ({ ...order, reviewable: user.role === 'customer' && order.status === 'Completed', unread: unreadCount(order, user) })) });
});
router.get('/:id', async (req, res, next) => {
  const order = await getOrder(req.session.user, req.params.id);
  if (!order) return next();
  const purchase = req.session.user.role === 'customer' && order.status === 'Completed'
    ? await reviewForOrder(order) : null;
  res.render('order', {
    title: order.orderNumber, order, ...conversation(order, req.session.user),
    purchase, review: purchase?.review, reviewNotice: notices.get(req.query.review),
    ratings: [5, 4, 3, 2, 1].map(value => ({ value, checked: purchase?.review?.rating === value }))
  });
});
export default router;
