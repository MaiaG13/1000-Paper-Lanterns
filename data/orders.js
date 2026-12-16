import { ObjectId } from 'mongodb';
import { orders, users } from '../config/database.js';
import { checkId, checkDate, sanitizeText, InputError } from '../helpers.js';
import { calculatePrice, shopToday, isoDate } from './pricing.js';
import { shippingAddress, notes as orderNotes } from './checkout.js';

// Order workflow: status rules, owner and customer actions, edits and the dashboards.
// The rules are pure functions (plan*) so they can be unit tested without MongoDB;
// the exported async functions load the order, plan the change and write it in one update.

export const FLOW = ['Pending', 'Accepted', 'In Production', 'Shipped', 'Completed'];
export const STATUSES = [...FLOW, 'Rejected', 'Cancelled'];
export const CLOSED = ['Completed', 'Rejected', 'Cancelled'];
export const ACTIVE = ['Pending', 'Accepted', 'In Production', 'Shipped'];

// Who may move an order from each status, and to where. Anything else is refused.
export const TRANSITIONS = {
  Pending: { owner: ['Accepted', 'Rejected', 'Cancelled'], customer: ['Cancelled'] },
  Accepted: { owner: ['In Production', 'Cancelled'], customer: ['Cancelled'] },
  'In Production': { owner: ['Shipped', 'Cancelled'], customer: [] },
  Shipped: { owner: ['Completed'], customer: [] },
  Completed: { owner: [], customer: [] },
  Rejected: { owner: [], customer: [] },
  Cancelled: { owner: [], customer: [] }
};

const DAY = 86400000;
const MAX_ADJUSTMENT = 10000;
const cents = dollars => Math.round(dollars * 100);
const dollars = amount => amount / 100;
const money = value => (value < 0 ? '-$' : '$') + Math.abs(value).toFixed(2);
const dateText = date => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);

function fail(message, status = 400) {
  const error = new InputError(message);
  error.status = status;
  return error;
}

export function orderScope(user) {
  return user.role === 'owner' ? {} : { customerId: checkId(user.id) };
}
export const listOrders = user => orders.find(orderScope(user)).sort({ createdAt: -1 }).toArray();
export const getOrder = (user, id) => orders.findOne({ ...orderScope(user), _id: checkId(id) });

/** The statuses this user may move the order to next. */
export function allowedNext(order, user) {
  return TRANSITIONS[order.status]?.[user.role] ?? [];
}

// ------------------------------------------------------------------
// Input checks (the browser runs the same checks in public/js/orders.js)
// ------------------------------------------------------------------

function blank(value) {
  return value === undefined || value === null || (typeof value === 'string' && !value.trim());
}

/** Optional plain text. Returns null when empty. */
export function checkNote(value, field = 'The note', max = 500) {
  if (blank(value)) return null;
  if (typeof value !== 'string') throw fail(field + ' must be plain text.');
  if (value.trim().length > max) throw fail(field + ' must be at most ' + max + ' characters.');
  try {
    return sanitizeText(value, max);
  } catch {
    throw fail(field + ' must be plain text.');
  }
}

/** A completion date from today (shop time) up to two years ahead. */
export function checkCompletionDate(value, now = new Date()) {
  if (blank(value)) throw fail('Enter an estimated completion date.');
  let date;
  try {
    date = checkDate(typeof value === 'string' ? value.trim() : value);
  } catch {
    throw fail('Enter the estimated completion date as a real date.');
  }
  const today = shopToday(now);
  if (date < today) throw fail('The estimated completion date can’t be in the past.');
  if (date - today > 730 * DAY) throw fail('The estimated completion date must be within two years.');
  return date;
}

export function checkCarrier(value) {
  if (blank(value)) throw fail('Enter the shipping carrier.');
  return checkNote(value, 'The carrier', 40);
}

export function checkTrackingNumber(value) {
  if (blank(value)) throw fail('Enter the tracking number.');
  const tracking = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^[A-Z0-9][A-Z0-9 -]{3,38}[A-Z0-9]$/.test(tracking))
    throw fail('Tracking numbers use 5 to 40 letters, digits, spaces or dashes.');
  return tracking;
}

/**
 * The owner's price adjustment when changing an accepted order: dollars with up to two decimals,
 * negative for a discount. A note is required whenever the amount is not zero.
 */
export function checkAdjustment(amount, note) {
  let value = 0;
  if (!blank(amount)) {
    const raw = typeof amount === 'number' ? String(amount) : typeof amount === 'string' ? amount.trim() : '';
    if (!/^-?\d+(\.\d{1,2})?$/.test(raw))
      throw fail('Enter the adjustment in dollars, like 15 or -7.50.');
    value = Number(raw);
    if (Math.abs(value) > MAX_ADJUSTMENT)
      throw fail('Adjustments must be between -$' + MAX_ADJUSTMENT + ' and $' + MAX_ADJUSTMENT + '.');
  }
  const reason = checkNote(note, 'The adjustment note', 200);
  if (value !== 0 && !reason) throw fail('Explain the adjustment so the customer knows what changed.');
  return { adjustment: value === 0 ? 0 : value, adjustmentNote: value === 0 ? null : reason };
}

/** Adds an adjustment to a fresh price breakdown. The total can't go below zero. */
export function applyAdjustment(priceBreakdown, { adjustment, adjustmentNote }) {
  const total = cents(priceBreakdown.total) + cents(adjustment);
  if (total < 0) throw fail('The adjustment can’t make the total less than $0.00.');
  return { ...priceBreakdown, adjustment, adjustmentNote, total: dollars(total) };
}

function historyEntry(user, status, note, now) {
  return { _id: new ObjectId(), status, changedBy: checkId(user.id), changedByRole: user.role, note, timestamp: now };
}

// ------------------------------------------------------------------
// Pure planning: what one action changes, or why it isn't allowed
// ------------------------------------------------------------------

/**
 * Plans a status change. Throws InputError with status 400 (bad input), 403 (wrong role)
 * or 409 (not possible from the current status).
 * @returns {{ set: object, entry: object }} fields to $set and the status history entry to $push
 */
export function planTransition(order, user, next, input = {}, now = new Date()) {
  if (!STATUSES.includes(next)) throw fail('Choose a valid order status.');
  if (!['owner', 'customer'].includes(user.role)) throw fail('Sign in again.', 403);
  const current = order.status;
  if (current === next) throw fail('This order is already ' + current + '.', 409);
  if (!allowedNext(order, user).includes(next)) {
    if (user.role === 'customer' && next === 'Cancelled' && current === 'In Production')
      throw fail('Production has started, so the order can’t be cancelled here. Ask the shop in messages.', 409);
    if (user.role === 'customer' && allowedNext(order, { role: 'owner' }).includes(next))
      throw fail('Only the shop owner can mark an order ' + next + '.', 403);
    if (next === 'Cancelled' && ['Shipped', ...CLOSED].includes(current))
      throw fail('A ' + current.toLowerCase() + ' order can’t be cancelled.', 409);
    if (next === 'Rejected') throw fail('Only pending orders can be rejected.', 409);
    throw fail('A ' + current.toLowerCase() + ' order can’t be marked ' + next + '.', 409);
  }

  const set = { status: next, updatedAt: now };
  let note = checkNote(input.note, next === 'Rejected' || next === 'Cancelled' ? 'The reason' : 'The note');

  if (next === 'Accepted') {
    set.estimatedCompletion = checkCompletionDate(input.estimatedCompletion, now);
    note ??= 'Estimated completion ' + dateText(set.estimatedCompletion) + '.';
  } else if (next === 'In Production') {
    if (!blank(input.estimatedCompletion)) set.estimatedCompletion = checkCompletionDate(input.estimatedCompletion, now);
  } else if (next === 'Shipped') {
    set.carrier = checkCarrier(input.carrier);
    set.trackingNumber = checkTrackingNumber(input.trackingNumber);
    note ??= 'Shipped with ' + set.carrier + ', tracking ' + set.trackingNumber + '.';
  } else if (next === 'Rejected') {
    if (!note) throw fail('Give the customer a reason for rejecting the order.');
  } else if (next === 'Cancelled') {
    if (!note && user.role === 'owner') throw fail('Give the customer a reason for cancelling the order.');
    note ??= 'Cancelled by the customer.';
  }
  return { set, entry: historyEntry(user, next, note, now) };
}

/**
 * Plans an owner correction without a status change: a new estimated completion date while the
 * order is being made, or new tracking details after it ships. Saved to the history too.
 */
export function planDetails(order, user, input = {}, now = new Date()) {
  if (user.role !== 'owner') throw fail('Only the shop owner can change order details.', 403);
  const set = { updatedAt: now };
  let note;
  if (['Accepted', 'In Production'].includes(order.status)) {
    set.estimatedCompletion = checkCompletionDate(input.estimatedCompletion, now);
    note = 'Estimated completion changed to ' + dateText(set.estimatedCompletion) + '.';
  } else if (order.status === 'Shipped') {
    set.carrier = checkCarrier(input.carrier);
    set.trackingNumber = checkTrackingNumber(input.trackingNumber);
    note = 'Tracking changed to ' + set.carrier + ' ' + set.trackingNumber + '.';
  } else {
    throw fail('A ' + order.status.toLowerCase() + ' order has no details to change.', 409);
  }
  const extra = checkNote(input.note);
  return { set, entry: historyEntry(user, order.status, extra ? note + ' ' + extra : note, now) };
}

/** Who may change the design now: the customer while Pending, the owner once Accepted. */
export function canEdit(order, user) {
  return (user.role === 'customer' && order.status === 'Pending') ||
    (user.role === 'owner' && order.status === 'Accepted');
}

export function editRefusal(order, user) {
  if (user.role === 'customer') {
    return order.status === 'Accepted'
      ? 'The shop has accepted this order. Ask in messages and the owner will apply the change and the new price.'
      : 'Only pending orders can be changed.';
  }
  return order.status === 'Pending'
    ? 'Accept the order first, or ask the customer to change it while it’s pending.'
    : 'Only accepted orders can be changed by the shop.';
}

/** The order's design in the builder's form fields, for editing or ordering again. */
export function designFields(order) {
  const c = order.customization ?? {};
  const id = option => option?.optionId?.toString() ?? '';
  return {
    size: c.size ?? '', remote: c.remote ?? 'No remote',
    patternId: id(c.pattern), lightingId: id(c.lighting),
    colorIds: (c.colors ?? []).map(id).filter(Boolean), addOnIds: (c.addOns ?? []).map(id).filter(Boolean),
    quantity: String(order.quantity ?? 1), neededBy: order.neededBy ? isoDate(order.neededBy) : '',
    giftMessage: c.giftMessage ?? '', notes: order.notes ?? ''
  };
}

// ------------------------------------------------------------------
// Database actions
// ------------------------------------------------------------------

// The status in the filter makes the write fail if someone else changed the order first.
async function apply(order, user, { set, entry }) {
  const result = await orders.updateOne(
    { ...orderScope(user), _id: order._id, status: order.status },
    { $set: set, $push: { statusHistory: entry } }
  );
  if (!result.matchedCount) throw fail('This order was just changed. Reload the page to see its current status.', 409);
}

/** Moves an order to a new status. Returns null when the order isn't found in this user's scope. */
export async function transitionOrder(user, id, next, input = {}, { now = new Date() } = {}) {
  const order = await getOrder(user, id);
  if (!order) return null;
  await apply(order, user, planTransition(order, user, next, input, now));
  return getOrder(user, id);
}

/** Owner correction of the completion date or tracking details. */
export async function updateOrderDetails(user, id, input = {}, { now = new Date() } = {}) {
  const order = await getOrder(user, id);
  if (!order) return null;
  await apply(order, user, planDetails(order, user, input, now));
  return getOrder(user, id);
}

/**
 * Changes the design of an order and re-prices it with calculatePrice, so totals match checkout.
 * Customers can change a Pending order (design, shipping address and notes).
 * The owner can change an Accepted order (design and shipping address) and add a price adjustment.
 */
export async function editOrder(user, id, raw = {}, { now = new Date() } = {}) {
  const order = await getOrder(user, id);
  if (!order) return null;
  if (!canEdit(order, user)) throw fail(editRefusal(order, user), 409);
  const priced = await calculatePrice(order.productId, raw, { now });
  const owner = user.role === 'owner';
  const adjustment = owner ? checkAdjustment(raw.adjustment, raw.adjustmentNote) : { adjustment: 0, adjustmentNote: null };
  const priceBreakdown = applyAdjustment(priced.priceBreakdown, adjustment);
  const set = {
    customization: priced.customization, productId: priced.product._id, quantity: priced.design.quantity, neededBy: priced.design.neededBy,
    shippingAddress: await shippingAddress(owner ? order.customerId.toString() : user.id, raw),
    priceBreakdown, updatedAt: now
  };
  if (!owner) set.notes = orderNotes(raw.notes);
  let note = (owner ? 'Order changed by the shop.' : 'Order edited by the customer.') +
    ' New total ' + money(priceBreakdown.total) + '.';
  if (adjustment.adjustment) note += ' Adjustment ' + money(adjustment.adjustment) + ': ' + adjustment.adjustmentNote;
  await apply(order, user, { set, entry: historyEntry(user, order.status, note, now) });
  return getOrder(user, id);
}

// ------------------------------------------------------------------
// Dashboards
// ------------------------------------------------------------------

export const SORTS = {
  newest: { label: 'Newest first' },
  oldest: { label: 'Oldest first' },
  neededBy: { label: 'Needed-by date' },
  updated: { label: 'Recently updated' }
};
export const VIEWS = { all: 'All orders', active: 'Open orders', ...Object.fromEntries(STATUSES.map(s => [s, s])) };

/**
 * Checks dashboard filters from the query string. Unknown values are an error, not ignored.
 * With no status, the owner sees open orders and customers see all of theirs.
 */
export function dashboardQuery({ status, sort = 'newest', q = '' } = {}, role = 'customer') {
  if (status === undefined || status === '') status = role === 'owner' ? 'active' : 'all';
  if (typeof status !== 'string' || !Object.hasOwn(VIEWS, status)) throw fail('Choose a listed status.');
  if (typeof sort !== 'string' || !Object.hasOwn(SORTS, sort)) throw fail('Choose a listed sort order.');
  if (typeof q !== 'string' || q.trim().length > 60) throw fail('Search for at most 60 characters.');
  return { status, sort, q: q.trim() };
}

const time = value => value instanceof Date ? value.getTime() : 0;
const sorters = {
  newest: (a, b) => time(b.createdAt) - time(a.createdAt),
  oldest: (a, b) => time(a.createdAt) - time(b.createdAt),
  // Orders without a date go last.
  neededBy: (a, b) => (time(a.neededBy) || Infinity) - (time(b.neededBy) || Infinity) || time(a.createdAt) - time(b.createdAt),
  updated: (a, b) => time(b.updatedAt) - time(a.updatedAt)
};

/** Filters, searches and sorts orders in memory. Pure, so the dashboard rules are unit tested. */
export function filterOrders(list, { status, sort, q }) {
  const term = q.toLowerCase();
  return list
    .filter(order => status === 'all' || (status === 'active' ? ACTIVE.includes(order.status) : order.status === status))
    .filter(order => !term || [order.orderNumber, order.customerName, order.customization?.productName]
      .some(value => typeof value === 'string' && value.toLowerCase().includes(term)))
    .sort((a, b) => sorters[sort](a, b) || String(a.orderNumber).localeCompare(String(b.orderNumber)));
}

export function statusCounts(list) {
  const counts = Object.fromEntries(STATUSES.map(status => [status, 0]));
  for (const order of list) if (Object.hasOwn(counts, order.status)) counts[order.status]++;
  counts.active = ACTIVE.reduce((sum, status) => sum + counts[status], 0);
  counts.all = list.length;
  return counts;
}

/**
 * Every order in the user's scope with the owner's view of customer names, then filtered.
 * A shop of this size has few enough orders to filter in memory.
 * @returns {Promise<{ all: object[], orders: object[], counts: object }>}
 */
export async function listDashboard(user, query = {}) {
  const filters = dashboardQuery(query, user.role);
  const all = await orders.find(orderScope(user)).sort({ createdAt: -1 }).toArray();
  if (user.role === 'owner' && all.length) {
    const ids = [...new Set(all.map(order => order.customerId?.toString()).filter(Boolean))].map(id => new ObjectId(id));
    const names = new Map((await users.find({ _id: { $in: ids } }, { projection: { firstName: 1, lastName: 1 } })
      .toArray()).map(u => [u._id.toString(), u.firstName + ' ' + u.lastName]));
    for (const order of all) order.customerName = names.get(order.customerId?.toString()) ?? 'Unknown customer';
  }
  return { all, orders: filterOrders(all, filters), counts: statusCounts(all), filters };
}

export async function customerName(order) {
  const customer = await users.findOne({ _id: order.customerId }, { projection: { firstName: 1, lastName: 1, email: 1 } });
  return customer ? { name: customer.firstName + ' ' + customer.lastName, email: customer.email } : null;
}
