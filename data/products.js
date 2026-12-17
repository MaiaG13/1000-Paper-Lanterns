import { products } from '../config/database.js';
import { styles, sizes, checkId, checkPrice, checkString, checkInteger, sanitizeText, InputError, checkStyle, checkSize } from '../helpers.js';
import { getSettings } from './shopSettings.js';

export { styles, sizes };
export const sorts = {
  '': { label: 'Name (A–Z)', fields: { name: 1 } },
  reverse: { label: 'Name (Z–A)', fields: { name: -1 } },
  asc: { label: 'Lowest price', fields: { basePrice: 1 } },
  desc: { label: 'Highest price', fields: { basePrice: -1 } },
  rating: { label: 'Highest rated', fields: { averageRating: -1, reviewCount: -1 } },
  fastest: { label: 'Fastest to make', fields: { leadTimeDays: 1 } },
  newest: { label: 'Newest', fields: { createdAt: -1 } }
};

function present(value) {
  return value !== undefined && !(typeof value === 'string' && !value.trim());
}

export function catalogQuery({ style, size, minPrice, maxPrice, q, sort = '' } = {}) {
  const filter = { isActive: true };
  if (present(style)) {
    filter.style = checkStyle(style);
  }
  if (present(size)) {
    filter.size = checkSize(size);
  }
  if (present(minPrice) || present(maxPrice)) {
    const range = {};
    if (present(minPrice)) range.$gte = checkPrice(minPrice);
    if (present(maxPrice)) range.$lte = checkPrice(maxPrice);
    if (range.$gte > range.$lte) throw new InputError('Minimum price cannot exceed maximum price.');
    filter.basePrice = range;
  }
  if (present(q)) {
    const term = checkString(q, 'Search', 80);
    const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: pattern }, { description: pattern }];
  }
  if (typeof sort !== 'string' || !Object.hasOwn(sorts, sort)) throw new InputError('Choose a listed sort order.');
  const fields = sorts[sort].fields;
  return { filter, order: { ...fields, name: fields.name ?? 1, _id: 1 } };
}

export async function listProducts(query) {
  const { filter, order } = catalogQuery(query);
  const shop = await getSettings();
  const inactiveSizes = shop?.inactiveSizes ?? [];

  if (inactiveSizes.length > 0) {
    filter.size = filter.size === undefined ? { $nin: inactiveSizes } : { $eq: filter.size, $nin: inactiveSizes };
  }
  return products.find(filter, { projection: { reviews: 0 } })
    .collation({ locale: 'en', strength: 2 }).sort(order).toArray();
}

export function getProduct(id) {
  return products.findOne({ _id: checkId(id), isActive: true });
}

export function listOwnerProducts() {
  return products.find({}, { projection: { reviews: 0 } })
    .collation({ locale: 'en', strength: 2 }).sort({ isActive: -1, name: 1, _id: 1 }).toArray();
}

export function getOwnerProduct(id) {
  return products.findOne({ _id: checkId(id) }, { projection: { reviews: 0 } });
}

// Keep review aggregates, publication state and order history out of the edit form.
export function productFields(input) {
  const style = checkStyle(input.style);
  const size = checkSize(input.size);
  const name = sanitizeText(checkString(input.name, 'Product name', 100), 100);
  const description = sanitizeText(checkString(input.description, 'Description', 2000));
  const basePrice = checkPrice(input.basePrice);
  const shippingPrice = checkPrice(input.shippingPrice);
  if (basePrice === 0) throw new InputError('Base price must be greater than zero.');
  const leadTimeDays = checkInteger(input.leadTimeDays, 1, 365);
  return { name, description, style, size, basePrice, shippingPrice, leadTimeDays };
}

export async function createProduct(input, images) {
  const fields = productFields(input);
  const result = await products.insertOne({
    ...fields, images: productImages(images, fields.style), isActive: true,
    reviews: [], reviewCount: 0, averageRating: 0, createdAt: new Date()
  });
  if (!result.acknowledged || !result.insertedId){throw new Error('Could not create product');}
  return result.insertedId;
}

export async function updateProduct(id, input, images) {
  const fields = productFields(input);
  if (images !== undefined) fields.images = productImages(images, fields.style);
  const result = await products.updateOne({ _id: checkId(id) }, { $set: fields });
  if (!result.acknowledged){throw new Error('Could not update product');}
  return result.matchedCount === 1;
}

export async function setProductActive(id, isActive) {
  if (typeof isActive !== 'boolean') throw new InputError('Invalid product status.');
  const result = await products.updateOne({ _id: checkId(id) }, { $set: { isActive } });
    if (!result.acknowledged){throw new Error('Could not update product status');}
  return result.matchedCount === 1;
}

function productImages(images, style) {
  if (images === undefined || (Array.isArray(images) && !images.length))
  {
    const artwork = styles.includes(style) ? style : 'lantern';
    return ['/public/images/' + artwork + '.svg'];
  }
  if (!Array.isArray(images) || !images.every(path => typeof path === 'string' &&
      /^\/public\/uploads\/products\/[a-f0-9-]{36}\.(jpg|png)$/.test(path))) throw new InputError('Invalid product image.');
  return images;
}

export function getProductForSize(style, size) {
  return products.findOne({
    style: checkStyle(style),
    size: checkSize(size),
    isActive: true
  });
}