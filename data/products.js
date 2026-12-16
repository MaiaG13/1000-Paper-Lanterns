import { products } from '../config/database.js';
import { checkId, checkPrice, checkString, InputError } from '../helpers.js';

export const styles = ['Nightlight', 'Shell', 'Centerpiece'];
export const sizes = ['Small', 'Medium', 'Large'];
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
    if (!styles.includes(style)) throw new InputError('Choose a listed style.');
    filter.style = style;
  }
  if (present(size)) {
    if (!sizes.includes(size)) throw new InputError('Choose a listed size.');
    filter.size = size;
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

export function listProducts(query) {
  const { filter, order } = catalogQuery(query);
  return products.find(filter, { projection: { reviews: 0 } })
    .collation({ locale: 'en', strength: 2 }).sort(order).toArray();
}

export function getProduct(id) {
  return products.findOne({ _id: checkId(id), isActive: true });
}

// TODO Owner createProduct(input), updateProduct(id, input), archiveProduct(id).
