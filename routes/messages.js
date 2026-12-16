import { Router } from 'express';
import { checkId } from '../helpers.js';
import { getOrder } from '../data/orders.js';
import { markRead, sendMessage, threadClosed, unreadCounts } from '../data/messages.js';

const router = Router();
const formatTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short'
});

export function conversation(order, user) {
  return {
    closed: threadClosed(order),
    messages: order.messages.map(message => ({
      id: message._id.toString(), text: message.text,
      iso: message.sentAt.toISOString(), time: formatTime.format(message.sentAt) + ' ET',
      mine: message.senderRole === user.role,
      sender: message.senderRole === user.role ? 'You' : user.role === 'owner' ? 'Customer' : 'Shop owner',
      unread: !message.isRead && message.senderRole !== user.role
    }))
  };
}

router.get('/unread', async (req, res) => res.json(await unreadCounts(req.session.user)));

router.get('/:id/messages', async (req, res, next) => {
  const order = await getOrder(req.session.user, req.params.id);
  if (!order) return next();
  if (req.query.after) {
    const after = checkId(req.query.after);
    const index = order.messages.findIndex(message => message._id.equals(after));
    order.messages = order.messages.slice(index + 1);
  }
  res.render('partials/messageList', { layout: false, ...conversation(order, req.session.user) });
});

router.post('/:id/messages', async (req, res, next) => {
  const message = await sendMessage(req.session.user, req.params.id, req.body?.text);
  if (!message) return next();
  if (req.accepts(['html', 'json']) === 'json') return res.status(201).json({ id: message._id });
  res.redirect(303, '/orders/' + req.params.id + '#messages');
});

router.post('/:id/messages/read', async (req, res, next) => {
  if (!await markRead(req.session.user, req.params.id, req.body?.ids)) return next();
  res.sendStatus(204);
});

export default router;
