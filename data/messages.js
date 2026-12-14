export const unreadCount = (order, user) =>
  order.messages.filter(m => !m.isRead && m.senderRole !== user.role).length;

export const threadClosed = order => ['Completed', 'Cancelled', 'Rejected'].includes(order.status);
// TODO sendMessage(user, orderId, text) and markRead(user, orderId) using orderScope.
