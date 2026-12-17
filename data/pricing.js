import { ObjectId } from 'mongodb';
import { options, products } from '../config/database.js';
import { getProduct, getProductForSize } from './products.js';
import { getSettings, MAX_QUANTITY } from './shopSettings.js';
import { checkSize, checkDate, checkInteger, sanitizeText, InputError } from '../helpers.js';

// One price calculation for AJAX quotes, checkout, order edits and the seed, so totals always agree.
// Money is computed in whole cents and stored in dollars, matching the database proposal.

export { MAX_QUANTITY };
export const SHOP_TIME_ZONE = 'America/New_York';
const DAY = 86400000;
const types = { pattern: 'style', color: 'color', lighting: 'lighting', addOn: 'add-on' };

const cents = dollars => Math.round(dollars * 100);
const dollars = amount => amount / 100;

function fail(message, status = 400) {
  const error = new InputError(message);
  error.status = status;
  return error;
}

function pickId(value, message) {
  if (value instanceof ObjectId) return value;
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value.trim())) throw fail(message);
  return new ObjectId(value.trim());
}

// Forms send one checked box as a string and several as an array.
function idList(value, message, max) {
  const list = value === undefined || value === '' ? [] : Array.isArray(value) ? value : [value];
  if (list.length > max) throw fail(message);
  const ids = list.map(id => pickId(id, message));
  return ids.filter((id, i) => ids.findIndex(other => other.equals(id)) === i);
}

function optionalText(value, field, max) {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return '';
  if (typeof value !== 'string') throw fail(field + ' must be plain text.');
  if (value.trim().length > max) throw fail(field + ' must be at most ' + max + ' characters.');
  try {
    return sanitizeText(value, max);
  } catch {
    throw fail(field + ' must be plain text.');
  }
}

// Today's date where the shop is, as a UTC-midnight Date (the same form checkDate returns).
export function shopToday(now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIME_ZONE }).format(now);
  return new Date(day + 'T00:00:00Z');
}

export const isoDate = date => date.toISOString().slice(0, 10);

/** Checks the shape of a design from a form or JSON body. Availability and prices are checked later. */
export function normalizeDesign(raw = {}) {
  let quantity;
  try {
    quantity = checkInteger(raw.quantity ?? 1, 1, MAX_QUANTITY);
  } catch {
    throw fail('Quantity must be a whole number from 1 to ' + MAX_QUANTITY + '.');
  }
  let neededBy = null;
  if (typeof raw.neededBy === 'string' && raw.neededBy.trim()) {
    try {
      neededBy = checkDate(raw.neededBy.trim());
    } catch {
      throw fail('Enter the needed-by date as a real date.');
    }
  } else if (raw.neededBy !== undefined && raw.neededBy !== '' && raw.neededBy !== null) {
    throw fail('Enter the needed-by date as a real date.');
  }
  const remote = raw.remote === undefined ? 'No remote' : raw.remote;
  if (!['Remote', 'No remote'].includes(remote)) throw fail('Choose Remote or No remote.');
  return {
    patternId: pickId(raw.patternId, 'Choose a style.'),
    size: raw.size === undefined ? undefined : checkSize(raw.size),
    remote,
    lightingId: pickId(raw.lightingId, 'Choose battery or plug-in lighting.'),
    addOnIds: idList(raw.addOnIds, 'Choose valid add-ons.', 20),
    quantity,
    neededBy,
    giftMessage: optionalText(raw.giftMessage, 'The gift message', 200)
  };
}

const snapshot = option => ({ optionId: option._id, name: option.name, price: option.price });

/**
 * Prices a normalized design. Pure: takes the product, the option documents, the shop settings and
 * today's date, so it can be unit tested and reused by the seed.
 * @returns {{customization, priceBreakdown, quote}} customization and priceBreakdown match the order schema
 */
export function priceDesign(product, optionDocs, shop, design, today = shopToday()) {
  const size = checkSize(design.size === undefined ? product.size : design.size);
  const byId = new Map(optionDocs.map(option => [option._id.toString(), option]));
  const choose = (id, type) => {
    const option = byId.get(id.toString());
    if (!option || !option.isActive)
      throw fail('One of your choices is no longer available. Please choose again.');
    if (option.type !== type) throw fail(option.name + ' is not a ' + types[type] + ' choice.');
    if (!option.allowedSizes?.includes(size))
      throw fail(option.name + ' is not available for ' + size.toLowerCase() + ' lanterns.');
    return option;
  };

  const pattern = choose(design.patternId, 'pattern');
  const lighting = choose(design.lightingId, 'lighting');
  const addOns = design.addOnIds.map(id => choose(id, 'addOn'));

  const daysUntil = design.neededBy ? Math.round((design.neededBy - today) / DAY) : null;
  if (daysUntil !== null && daysUntil < 1) throw fail('Choose a needed-by date after today.');
  const rush = daysUntil !== null && daysUntil < product.leadTimeDays;

  const basePrice = cents(product.basePrice);
  const optionsTotal = [lighting, ...addOns].reduce((sum, o) => sum + cents(o.price), 0);
  const unitPrice = basePrice + optionsTotal;
  const subtotal = unitPrice * design.quantity;
  const tier = [...(shop.bulkDiscountTiers ?? [])]
    .filter(t => design.quantity >= t.minQuantity)
    .sort((a, b) => b.minQuantity - a.minQuantity)[0];
  const bulkPercent = tier?.percentOff ?? 0;
  const bulkDiscount = Math.round(subtotal * bulkPercent / 100);
  const rushFee = rush ? Math.round(subtotal * shop.rushFeePercent / 100) : 0;
  const shipping = cents(product.shippingPrice) * design.quantity;
  const total = subtotal - bulkDiscount + rushFee + shipping;

  return {
    customization: {
      productName: product.name, 
      style: product.style, 
      pattern: snapshot(pattern),
      size,
      remote: design.remote ?? 'No remote',
      lighting: snapshot(lighting),
      addOns: addOns.map(snapshot),
      giftMessage: design.giftMessage,
      colors: []
    },
    priceBreakdown: {
      basePrice: dollars(basePrice), optionsTotal: dollars(optionsTotal), colorCharge: 0,
      unitPrice: dollars(unitPrice), subtotal: dollars(subtotal), bulkDiscount: dollars(bulkDiscount),
      rushFee: dollars(rushFee), shipping: dollars(shipping), adjustment: 0, adjustmentNote: null,
      total: dollars(total)
    },
    quote: {
      quantity: design.quantity, bulkPercent, rush, rushFeePercent: shop.rushFeePercent,
      leadTimeDays: product.leadTimeDays,
      standardDate: isoDate(new Date(today.getTime() + product.leadTimeDays * DAY))
    }
  };
}

/** Loads the product, the chosen options and the shop settings, then prices the design. */
export async function calculatePrice(productId, raw, { now = new Date() } = {}) {
  const temp = await getProduct(productId);
  if (!temp) throw fail('That lantern is no longer available.', 404);
  const design = normalizeDesign(raw);
  const size = design.size === undefined ? temp.size : design.size;
  const ids = [design.patternId, design.lightingId, ...design.addOnIds];
  const [optionDocs, shop] = await Promise.all([options.find({ _id: { $in: ids } }).toArray(), getSettings()]);
  if (!shop) throw new Error('Shop settings are missing. Run the seed.');
  if(shop.inactiveSizes?.includes(size)) throw fail('That size is currently unavailable.', 400);
  const pattern = optionDocs.find(option => option._id.equals(design.patternId));
  if(!pattern || !pattern.isActive || pattern.type !== 'pattern') throw fail('Choose an available style.', 400);
  const product = pattern.name === temp.style && size === temp.size? temp: await getProductForSize(pattern.name, size);
  if(!product) throw fail('That style is unavailable in the selected size.', 400);
  return { product, design, ...priceDesign(product, optionDocs, shop, design, shopToday(now)) };
}

/**
 * Every active option, grouped for the builder, marked available or not for the chosen size.
 * Options the size can't use are shown disabled with the reason instead of being hidden.
 */
export async function getBuilderOptions(size) {
  const activeOptions = await options.find({ isActive: true }).sort({ price: 1, name: 1 }).toArray();
  const shop = await getSettings();
  const inactiveSizes = shop?.inactiveSizes ?? [];
  const activeProducts = await products.find(
    { isActive: true, size: { $nin: inactiveSizes } },
    { projection: { style: 1, size: 1 } }
  ).toArray();
  const groups = { pattern: [], color: [], lighting: [], addOn: [] };
  for (const option of activeOptions) {
    if (!groups[option.type]) continue;
    let allowedSizes = option.allowedSizes ?? [];
    if (option.type === 'pattern')
    {
      allowedSizes = allowedSizes.filter(optionSize =>
        activeProducts.some(product =>
          product.style === option.name && product.size === optionSize
        )
      );
    }
    groups[option.type].push({
      ...option,
      allowedSizes,
      available: option.type === 'pattern' ? allowedSizes.length > 0 : allowedSizes.includes(size)
    });

  }
  return groups;
}
