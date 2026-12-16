import { Router } from 'express';
import {
  getOrder, listDashboard, transitionOrder, updateOrderDetails, editOrder, allowedNext, canEdit, editRefusal,
  designFields, customerName, FLOW, ACTIVE, CLOSED, VIEWS, SORTS
} from '../data/orders.js';
import { getProduct } from '../data/products.js';
import { getProfile } from '../data/users.js';
import { shopToday, isoDate } from '../data/pricing.js';
import messages, { conversation } from './messages.js';
import { unreadCount } from '../data/messages.js';
import reviews from './reviews.js';
import { reviewForOrder } from '../data/reviews.js';
import { renderBuilder, summaryFor } from './builder.js';
import { notice } from '../middleware.js';
import { InputError } from '../helpers.js';
import { FieldError } from '../public/js/account-fields.js';

const router = Router();
router.use(reviews);
router.use(messages);

const reviewNotices = new Map([['created', 'Review published'], ['updated', 'Review updated'], ['deleted', 'Review deleted']]);
const doneNotices = new Map([
  ['Accepted', 'Order accepted. The customer can see the estimated completion date.'],
  ['Rejected', 'Order rejected. The customer can see your reason.'],
  ['In Production', 'Order marked In Production.'],
  ['Shipped', 'Order marked Shipped. The customer can see the tracking number.'],
  ['Completed', 'Order marked Completed.'],
  ['Cancelled', 'Order cancelled.'],
  ['details', 'Order details updated.'],
  ['edited', 'Order updated and re-priced.']
]);

const isUserError = error => error instanceof InputError || error instanceof FieldError;
const wantsJson = req => req.accepts(['html', 'json']) === 'json';
const text = value => typeof value === 'string' ? value : '';
const money = value => typeof value === 'number' ? '$' + value.toFixed(2) : '';
const slug = status => 'status-' + String(status).toLowerCase().replace(/\s+/g, '-');
const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const moment = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/New_York' });
const shortDay = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'America/New_York' });
// Calendar dates (needed-by, estimated completion) are stored as UTC midnight; timestamps are shown in shop time.
const dateOnly = value => value instanceof Date ? day.format(value) : '';
const when = value => value instanceof Date ? moment.format(value) + ' ET' : '';

const STEP_TEXT = {
  Pending: 'Waiting for the shop to review',
  Accepted: 'Confirmed by the shop',
  'In Production': 'Being handwoven',
  Shipped: 'On its way',
  Completed: 'Delivered',
  Rejected: 'The shop couldn’t take this order',
  Cancelled: 'This order was cancelled'
};

/** The progress steps, with the date each was first reached. Stopped orders end at Rejected or Cancelled. */
export function timeline(order) {
  const reached = new Map();
  for (const entry of order.statusHistory ?? []) {
    if (!reached.has(entry.status)) reached.set(entry.status, entry.timestamp);
  }
  const stopped = !FLOW.includes(order.status);
  const furthest = stopped
    ? Math.max(0, ...FLOW.map((status, i) => reached.has(status) ? i : -1))
    : FLOW.indexOf(order.status);
  const step = (status, state) => ({
    status, state, text: STEP_TEXT[status], current: state === 'current' || state === 'stopped',
    date: reached.has(status) ? shortDay.format(reached.get(status)) : ''
  });
  if (stopped) {
    return [...FLOW.slice(0, furthest + 1).map(status => step(status, 'done')), step(order.status, 'stopped')];
  }
  return FLOW.map((status, i) => step(status,
    i < furthest || (i === furthest && status === 'Completed') ? 'done' : i === furthest ? 'current' : 'upcoming'));
}

const who = (entry, user) => entry.changedByRole === user.role ? 'You'
  : entry.changedByRole === 'owner' ? 'The shop' : 'The customer';

/** What the current user can do next, for the action forms. Mirrors the server rules exactly. */
function actionsFor(order, user) {
  const next = new Set(allowedNext(order, user));
  const owner = user.role === 'owner';
  const actions = {
    accept: owner && next.has('Accepted'),
    reject: owner && next.has('Rejected'),
    start: owner && next.has('In Production'),
    ship: owner && next.has('Shipped'),
    complete: owner && next.has('Completed'),
    // A pending order is rejected rather than cancelled by the owner, so only show Reject there.
    cancel: next.has('Cancelled') && !(owner && order.status === 'Pending'),
    estimate: owner && ['Accepted', 'In Production'].includes(order.status),
    tracking: owner && order.status === 'Shipped',
    edit: canEdit(order, user),
    askInMessages: !owner && ['Accepted', 'In Production'].includes(order.status)
  };
  actions.any = Object.values(actions).some(Boolean);
  return actions;
}

function hasFullBreakdown(breakdown) {
  return breakdown && ['basePrice', 'optionsTotal', 'colorCharge', 'unitPrice', 'subtotal', 'bulkDiscount',
    'rushFee', 'shipping', 'adjustment', 'total'].every(key => typeof breakdown[key] === 'number');
}

// Orders store amounts, not the percentages used, so work them out for the price table labels.
const percent = (part, whole) => whole > 0 ? Math.round(part / whole * 10000) / 100 : 0;
function percentages(b, quantity) {
  return { quantity, bulkPercent: percent(b.bulkDiscount, b.subtotal), rushFeePercent: percent(b.rushFee, b.subtotal - b.bulkDiscount) };
}

/** Everything the order page and the AJAX status fragment show. Tolerates partial test orders. */
export function orderView(order, user) {
  const c = order.customization ?? {};
  const breakdown = order.priceBreakdown ?? {};
  return {
    id: order._id.toString(), orderNumber: order.orderNumber, status: order.status, statusClass: slug(order.status),
    statusText: STEP_TEXT[order.status], closed: CLOSED.includes(order.status),
    c, colorNames: (c.colors ?? []).map(o => o.name).join(', '), addOnNames: (c.addOns ?? []).map(o => o.name).join(', '),
    quantity: order.quantity, notes: order.notes, address: order.shippingAddress,
    placed: when(order.createdAt), neededBy: dateOnly(order.neededBy), rush: breakdown.rushFee > 0,
    estimatedCompletion: dateOnly(order.estimatedCompletion),
    estimatedValue: order.estimatedCompletion instanceof Date ? isoDate(order.estimatedCompletion) : '',
    carrier: order.carrier, trackingNumber: order.trackingNumber,
    total: money(breakdown.total),
    summary: hasFullBreakdown(breakdown) ? summaryFor(breakdown, percentages(breakdown, order.quantity)) : null,
    steps: timeline(order),
    history: (order.statusHistory ?? []).map(entry => ({
      status: entry.status, statusClass: slug(entry.status), note: entry.note,
      who: who(entry, user), time: when(entry.timestamp), iso: entry.timestamp?.toISOString?.()
    })).reverse(),
    actions: actionsFor(order, user),
    minDate: isoDate(shopToday())
  };
}

function rowView(order, user) {
  const breakdown = order.priceBreakdown ?? {};
  return {
    id: order._id.toString(), orderNumber: order.orderNumber, status: order.status, statusClass: slug(order.status),
    productName: order.customization?.productName ?? 'Lantern', quantity: order.quantity,
    customerName: order.customerName, total: money(breakdown.total),
    placed: order.createdAt instanceof Date ? shortDay.format(order.createdAt) : '',
    neededBy: dateOnly(order.neededBy), rush: breakdown.rushFee > 0,
    estimatedCompletion: ACTIVE.includes(order.status) ? dateOnly(order.estimatedCompletion) : '',
    carrier: order.carrier, trackingNumber: order.trackingNumber,
    unread: unreadCount(order, user),
    editable: canEdit(order, user),
    reviewable: user.role === 'customer' && order.status === 'Completed',
    steps: ACTIVE.includes(order.status) ? timeline(order) : null
  };
}

const renderString = (res, view, data) => new Promise((resolve, reject) =>
  res.render(view, { ...data, layout: false }, (error, html) => error ? reject(error) : resolve(html)));

async function renderOrder(req, res, order, { error = '', message = '', status = 200 } = {}) {
  const user = req.session.user;
  const view = orderView(order, user);
  const purchase = user.role === 'customer' && order.status === 'Completed' ? await reviewForOrder(order) : null;
  const [customer, product] = await Promise.all([
    user.role === 'owner' ? customerName(order) : null,
    user.role === 'customer' && order.productId ? getProduct(order.productId).catch(() => null) : null
  ]);
  res.status(status).render('order', {
    title: 'Order ' + order.orderNumber, order, view, customer, canReorder: Boolean(product),
    workflowError: error, workflowNotice: message,
    ...conversation(order, user),
    purchase, review: purchase?.review, reviewNotice: reviewNotices.get(req.query.review),
    ratings: [5, 4, 3, 2, 1].map(value => ({ value, checked: purchase?.review?.rating === value }))
  });
}

// ------------------------------------------------------------------
// Dashboards
// ------------------------------------------------------------------

router.get('/', async (req, res) => {
  const user = req.session.user;
  const owner = user.role === 'owner';
  const { all, orders, counts, filters } = await listDashboard(user, req.query);
  const rows = orders.map(order => rowView(order, user));
  const results = { rows, count: rows.length, single: rows.length === 1, owner, filtered: filters.status !== 'all' || filters.q };
  if (req.get('X-Orders-Results') === '1') return res.render('partials/orderResults', { ...results, layout: false });

  const statuses = Object.entries(VIEWS).map(([value, label]) => ({
    value, label, count: counts[value], selected: value === filters.status
  }));
  const data = {
    title: owner ? 'Shop orders' : 'My orders', filters, statuses, results,
    sorts: Object.entries(SORTS).map(([value, { label }]) => ({ value, label, selected: value === filters.sort }))
  };
  if (owner) {
    data.tiles = ['Pending', 'Accepted', 'In Production', 'Shipped'].map(status => ({
      status, count: counts[status], statusClass: slug(status), href: '/orders?status=' + encodeURIComponent(status),
      hint: { Pending: 'to review', Accepted: 'to start', 'In Production': 'to ship', Shipped: 'on the way' }[status]
    }));
  } else {
    data.active = all.filter(order => ACTIVE.includes(order.status)).map(order => rowView(order, user));
    const addresses = (await getProfile(user.id))?.addresses ?? [];
    data.addresses = { count: addresses.length, single: addresses.length === 1, default: addresses.find(a => a.isDefault) };
  }
  res.render('orders', data);
});

// ------------------------------------------------------------------
// Order page and workflow actions
// ------------------------------------------------------------------

router.get('/:id', async (req, res, next) => {
  const order = await getOrder(req.session.user, req.params.id);
  if (!order) return next();
  await renderOrder(req, res, order, { message: doneNotices.get(text(req.query.done)) });
});

// Answers a workflow action: JSON with the refreshed status section for AJAX, or a redirect.
async function respond(req, res, order, key) {
  const message = doneNotices.get(key);
  if (!wantsJson(req)) return res.redirect(303, '/orders/' + order._id + '?done=' + encodeURIComponent(key) + '#workflow');
  const view = orderView(order, req.session.user);
  const html = await renderString(res, 'partials/orderWorkflow', { order, view, workflowNotice: message });
  res.json({ html, status: order.status, closed: view.closed, message });
}

async function refuse(req, res, error) {
  if (!isUserError(error)) throw error;
  const status = error.status ?? 400;
  if (wantsJson(req)) return res.status(status).json({ error: error.message });
  const order = await getOrder(req.session.user, req.params.id);
  if (!order) return notice(req, res, 404, 'Page not found', 'We couldn’t find that order.');
  await renderOrder(req, res, order, { error: error.message, status });
}

router.post('/:id/status', async (req, res, next) => {
  const body = req.body ?? {};
  try {
    const order = await transitionOrder(req.session.user, req.params.id, text(body.status), body);
    if (!order) return next();
    await respond(req, res, order, order.status);
  } catch (error) {
    await refuse(req, res, error);
  }
});

router.post('/:id/details', async (req, res, next) => {
  try {
    const order = await updateOrderDetails(req.session.user, req.params.id, req.body ?? {});
    if (!order) return next();
    await respond(req, res, order, 'details');
  } catch (error) {
    await refuse(req, res, error);
  }
});

// ------------------------------------------------------------------
// Editing (re-priced with calculatePrice) and ordering again, both on the builder page
// ------------------------------------------------------------------

async function matchingAddressId(customerId, address) {
  if (!address) return 'new';
  const saved = (await getProfile(customerId))?.addresses ?? [];
  const same = saved.find(a => ['fullName', 'street', 'city', 'state', 'zip'].every(key => a[key] === address[key]));
  return same ? same._id.toString() : 'new';
}

async function loadEditable(req, res, next) {
  const user = req.session.user;
  const order = await getOrder(user, req.params.id);
  if (!order) return next();
  if (!canEdit(order, user)) {
    await renderOrder(req, res, order, { error: editRefusal(order, user), status: 409 });
    return null;
  }
  const product = await getProduct(order.productId).catch(() => null);
  if (!product) {
    await renderOrder(req, res, order, { status: 409, error: 'This lantern is no longer in the catalog, so the design can’t be changed. ' +
      (user.role === 'owner' ? 'Cancel the order or keep it as it is.' : 'Cancel the order or ask the shop in messages.') });
    return null;
  }
  const owner = user.role === 'owner';
  const edit = {
    action: '/orders/' + order._id + '/edit', back: '/orders/' + order._id, orderNumber: order.orderNumber,
    owner, customerId: order.customerId.toString(),
    title: (owner ? 'Change order ' : 'Edit order ') + order.orderNumber,
    submitLabel: owner ? 'Save changes and new price' : 'Save changes'
  };
  return { order, product, edit };
}

router.get('/:id/edit', async (req, res, next) => {
  const found = await loadEditable(req, res, next);
  if (!found) return;
  const { order, product, edit } = found;
  const fields = designFields(order);
  if (edit.owner) {
    fields.adjustment = order.priceBreakdown?.adjustment ? String(order.priceBreakdown.adjustment) : '';
    fields.adjustmentNote = order.priceBreakdown?.adjustmentNote ?? '';
  }
  const address = order.shippingAddress ?? {};
  fields.addressId = await matchingAddressId(edit.customerId, order.shippingAddress);
  if (fields.addressId === 'new') Object.assign(fields, address);
  await renderBuilder(req, res, product, fields, '', edit);
});

router.post('/:id/edit', async (req, res, next) => {
  try {
    const order = await editOrder(req.session.user, req.params.id, req.body ?? {});
    if (!order) return next();
    res.redirect(303, '/orders/' + order._id + '?done=edited#workflow');
  } catch (error) {
    if (!isUserError(error)) throw error;
    const found = await loadEditable(req, res, next);
    if (!found) return;
    res.status(error.status ?? 400);
    await renderBuilder(req, res, found.product, req.body ?? {}, error.message, found.edit);
  }
});

// Opens the builder with this order's design. Nothing is saved until the customer places the new order.
router.get('/:id/again', async (req, res, next) => {
  const user = req.session.user;
  const order = await getOrder(user, req.params.id);
  if (!order) return next();
  if (user.role !== 'customer') return notice(req, res, 403, 'Customers only', 'Owner accounts can’t place orders.');
  const product = await getProduct(order.productId).catch(() => null);
  if (!product) return notice(req, res, 404, 'Lantern unavailable', 'That lantern is no longer in the catalog.');
  const { neededBy, ...fields } = designFields(order);
  await renderBuilder(req, res, product, { ...fields, neededBy: '', addressId: undefined });
});

export default router;
