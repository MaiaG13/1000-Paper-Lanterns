import { randomInt } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { orders } from '../config/database.js';
import { calculatePrice } from './pricing.js';
import { getAddress } from './users.js';
import { checkId, sanitizeText, InputError } from '../helpers.js';
import { addressFields } from '../public/js/account-fields.js';

const SHIPPING_FIELDS = ['fullName', 'street', 'city', 'state', 'zip'];

function fail(message, status = 400) {
  const error = new InputError(message);
  error.status = status;
  return error;
}

// A saved address is copied, never referenced, so later profile edits leave the order intact.
// Also used by order edits in data/orders.js, so edits follow the same address rules.
export async function shippingAddress(userId, raw) {
  let source;
  if (typeof raw.addressId === 'string' && raw.addressId && raw.addressId !== 'new') {
    try {
      source = await getAddress(userId, raw.addressId);
    } catch {
      source = null;
    }
    if (!source) throw fail('Choose one of your saved addresses, or enter a new one.');
  } else {
    // Same rules as the profile address form. The label is not stored on orders.
    source = addressFields({ ...raw, label: 'Order', isDefault: undefined });
    for (const key of ['fullName', 'street', 'city']) source[key] = sanitizeText(source[key]);
  }
  return Object.fromEntries(SHIPPING_FIELDS.map(key => [key, source[key]]));
}

export function notes(value) {
  if (value === undefined || (typeof value === 'string' && !value.trim())) return '';
  if (typeof value !== 'string' || value.trim().length > 1000)
    throw fail('Notes must be plain text of at most 1000 characters.');
  try {
    return sanitizeText(value, 1000);
  } catch {
    throw fail('Notes must be plain text of at most 1000 characters.');
  }
}

// Seeded orders use PL-1040 to PL-1046. New orders get a random five-digit number.
async function newOrderNumber() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const orderNumber = 'PL-' + randomInt(10000, 100000);
    if (!await orders.findOne({ orderNumber }, { projection: { _id: 1 } })) return orderNumber;
  }
  throw new Error('Could not create a unique order number.');
}

/**
 * Places a Pending order for a signed-in customer. The price is always recalculated on the server;
 * any price, customer ID or status in the form is ignored.
 * @param {{id: string, role: string}} user  req.session.user
 * @returns {Promise<{_id: ObjectId, orderNumber: string}>}
 */
export async function placeOrder(user, productId, raw = {}) {
  if (user?.role !== 'customer') throw fail('Only customer accounts can place orders.', 403);
  const customerId = checkId(user.id);
  const { product, design, customization, priceBreakdown } = await calculatePrice(productId, raw);
  const now = new Date();
  const order = {
    _id: new ObjectId(),
    orderNumber: await newOrderNumber(),
    customerId,
    productId: product._id,
    customization,
    quantity: design.quantity,
    neededBy: design.neededBy,
    notes: notes(raw.notes),
    shippingAddress: await shippingAddress(user.id, raw),
    priceBreakdown,
    status: 'Pending',
    estimatedCompletion: null,
    carrier: null,
    trackingNumber: null,
    statusHistory: [{ _id: new ObjectId(), status: 'Pending', changedBy: customerId,
      changedByRole: 'customer', note: 'Order placed', timestamp: now }],
    messages: [],
    createdAt: now,
    updatedAt: now
  };
  await orders.insertOne(order);
  return { _id: order._id, orderNumber: order.orderNumber };
}
