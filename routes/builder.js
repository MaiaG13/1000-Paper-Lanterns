import { Router } from 'express';
import { getProduct, sizes } from '../data/products.js';
import { getSettings } from '../data/shopSettings.js';
import { getProfile } from '../data/users.js';
import { getOrder } from '../data/orders.js';
import { calculatePrice, getBuilderOptions, shopToday, isoDate, MAX_QUANTITY } from '../data/pricing.js';
import { placeOrder } from '../data/checkout.js';
import { requireLogin, notice } from '../middleware.js';
import { InputError } from '../helpers.js';
import { FieldError } from '../public/js/account-fields.js';

const router = Router();
const isUserError = error => error instanceof InputError || error instanceof FieldError;
const wantsJson = req => req.accepts(['html', 'json']) === 'json';
const list = value => value === undefined || value === '' ? [] : Array.isArray(value) ? value : [value];
const text = value => typeof value === 'string' ? value : '';
const money = value => '$' + value.toFixed(2);

const GROUPS = [
  { key: 'pattern', legend: 'Style', input: 'radio', name: 'patternId', hint: 'Choose one lantern style.' },
  { key: 'color', legend: 'Straw colors', input: 'checkbox', name: 'colorIds' },
  { key: 'lighting', legend: 'Lighting', input: 'radio', name: 'lightingId', hint: 'Choose one.' },
  { key: 'addOn', legend: 'Add-ons', input: 'checkbox', name: 'addOnIds', hint: 'Optional extras.' }
];

// The current choices: from a submitted form, or sensible defaults (the first, cheapest available option).
function currentSelection(groups, raw, product) {
  const first = type => groups[type].find(option => option.available)?._id.toString();
  if (!raw) {
    const matching = groups.pattern.find(o => o.available && o.name === product.style);
    return { patternId: matching?._id.toString() ?? first('pattern'), lightingId: first('lighting'),
      colorIds: [first('color')].filter(Boolean), addOnIds: [] };
  }
  return { patternId: text(raw.patternId), lightingId: text(raw.lightingId),
    colorIds: list(raw.colorIds).map(String), addOnIds: list(raw.addOnIds).map(String) };
}

function groupsForView(groups, selection, size, shop) {
  const chosen = new Set([selection.patternId, selection.lightingId, ...selection.colorIds, ...selection.addOnIds]);
  return GROUPS.map(group => ({
    ...group,
    hint: group.key === 'color'
      ? 'Choose 1 to ' + shop.maxColors + '. Each color after the first adds ' + money(shop.extraColorPrice) + '.'
      : group.hint,
    choices: groups[group.key].map(option => ({
      id: option._id.toString(), name: option.name, description: option.description !== option.name ? option.description : null,
      allowedSizes: option.allowedSizes.join("|"), available: option.available,
      checked: option.available && chosen.has(option._id.toString()),
      priceLabel: option.price > 0 ? '+' + money(option.price) : 'Included',
      reason: 'Not available for ' + size.toLowerCase() + ' lanterns'
    }))
  })).filter(group => group.choices.length);
}

// The price table needs every field even before the first quote succeeds.
export function summaryFor(priceBreakdown, quote = {}) {
  const b = priceBreakdown;
  return { ...b, quantity: quote.quantity ?? 1, bulkPercent: quote.bulkPercent ?? 0,
    rushFeePercent: quote.rushFeePercent ?? 0, leadTimeDays: quote.leadTimeDays,
    showBulk: b.bulkDiscount > 0, showRush: b.rushFee > 0, showAdjustment: b.adjustment !== 0 };
}
const EMPTY = summaryFor({ basePrice: 0, optionsTotal: 0, colorCharge: 0, unitPrice: 0, subtotal: 0,
  bulkDiscount: 0, rushFee: 0, shipping: 0, adjustment: 0, adjustmentNote: null, total: 0 });

function tierText(shop) {
  const tiers = [...(shop.bulkDiscountTiers ?? [])].sort((a, b) => a.minQuantity - b.minQuantity);
  return tiers.map(t => t.percentOff + '% off ' + t.minQuantity + ' or more').join(', ');
}

/**
 * Renders the builder. Order edits and "order again" (routes/orders.js) reuse it with prefilled
 * choices. `edit` switches the form to change an existing order:
 * { action, back, orderNumber, owner, customerId, submitLabel, title }.
 */
export async function renderBuilder(req, res, product, raw = null, error = '', edit = null) {
  const size = sizes.includes(raw?.size) ? raw.size : product.size;
  const [groups, shop] = await Promise.all([getBuilderOptions(size), getSettings()]);
  if (!shop) throw new Error('Shop settings are missing. Run the seed.');
  const selection = currentSelection(groups, raw, product);
  const values = {
    quantity: raw ? text(raw.quantity) : '1', neededBy: text(raw?.neededBy),
    giftMessage: text(raw?.giftMessage), notes: text(raw?.notes),
    fullName: text(raw?.fullName), street: text(raw?.street), city: text(raw?.city),
    state: text(raw?.state), zip: text(raw?.zip),
    adjustment: text(raw?.adjustment), adjustmentNote: text(raw?.adjustmentNote)
  };

  let summary = EMPTY;
  let quoteError = '';
  try {
    const priced = await calculatePrice(product._id, { ...selection, size, remote: raw?.remote, quantity: values.quantity || 1,
      neededBy: values.neededBy, giftMessage: values.giftMessage });
    summary = summaryFor(priced.priceBreakdown, priced.quote);
  } catch (e) {
    if (!isUserError(e)) throw e;
    quoteError = e.message;
  }

  const user = req.session.user;
  let addresses = [];
  let newAddress = true;
  if (user?.role === 'customer' || edit) {
    // When the owner changes an order, offer the customer's saved addresses.
    const saved = (await getProfile(edit?.customerId ?? user.id))?.addresses ?? [];
    const pick = raw?.addressId !== undefined ? text(raw.addressId) : saved.find(a => a.isDefault)?._id.toString() ?? '';
    addresses = saved.map(a => ({ ...a, id: a._id.toString(), checked: a._id.toString() === pick }));
    newAddress = !addresses.some(a => a.checked);
  }

  res.render('builder', {
    title: edit?.title ?? 'Design your ' + product.name, product, shop, summary, quoteError, error, values, edit,
    withRemote: raw?.remote === 'Remote',
    sizes: sizes.map(value => ({ value, selected: value === size })),
    groups: groupsForView(groups, selection, size, shop), tiers: tierText(shop),
    minDate: isoDate(new Date(shopToday().getTime() + 86400000)), maxQuantity: MAX_QUANTITY,
    canOrder: user?.role === 'customer' || Boolean(edit), addresses, newAddress
  });
}

const joinNames = items => items.map(item => item.name).join(', ');

router.get('/placed/:orderId', requireLogin, async (req, res, next) => {
  const order = await getOrder(req.session.user, req.params.orderId);
  if (!order) return next();
  const c = order.customization;
  res.render('placed', {
    title: 'Order ' + order.orderNumber + ' placed', order, c, address: order.shippingAddress,
    summary: summaryFor(order.priceBreakdown, { quantity: order.quantity }),
    colorNames: joinNames(c.colors), addOnNames: joinNames(c.addOns),
    neededBy: order.neededBy ? isoDate(order.neededBy) : ''
  });
});

router.get('/:id', async (req, res, next) => {
  const product = await getProduct(req.params.id);
  if (!product) return next();
  await renderBuilder(req, res, product);
});

// AJAX: prices the current design. Guests can get quotes too.
router.post('/:id/quote', async (req, res) => {
  try {
    const priced = await calculatePrice(req.params.id, req.body ?? {});
    res.json({ summary: summaryFor(priced.priceBreakdown, priced.quote) });
  } catch (error) {
    if (!isUserError(error)) throw error;
    res.status(error.status ?? 400).json({ error: error.message });
  }
});

router.post('/:id/order', requireLogin, async (req, res) => {
  if (req.session.user.role !== 'customer')
    return notice(req, res, 403, 'Customers only', 'Owner accounts can’t place orders.');
  try {
    const order = await placeOrder(req.session.user, req.params.id, req.body ?? {});
    const url = '/builder/placed/' + order._id;
    if (wantsJson(req)) return res.status(201).json({ orderId: order._id, orderNumber: order.orderNumber, url });
    res.redirect(303, url);
  } catch (error) {
    if (!isUserError(error)) throw error;
    if (wantsJson(req)) return res.status(error.status ?? 400).json({ error: error.message });
    const product = await getProduct(req.params.id).catch(() => null);
    if (!product) return notice(req, res, 404, 'Lantern unavailable', 'That lantern is no longer available.');
    res.status(error.status ?? 400);
    await renderBuilder(req, res, product, req.body ?? {}, error.message);
  }
});

export default router;
