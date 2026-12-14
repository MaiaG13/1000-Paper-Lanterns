import { products } from '../config/database.js';
import { checkId, checkPrice, checkString } from '../helpers.js';

export function listProducts({ style, size, minPrice, maxPrice, q, sort } = {}) {
  const filter = { isActive: true };
  if (style) filter.style = checkString(style);
  if (size) filter.size = checkString(size);
  if (minPrice || maxPrice) {
    filter.basePrice = {};
    if (minPrice) filter.basePrice.$gte = checkPrice(minPrice);
    if (maxPrice) filter.basePrice.$lte = checkPrice(maxPrice);
  }
  if (q) filter.name = { $regex: checkString(q, 'Search', 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const order = sort === 'asc' ? { basePrice: 1 } : sort === 'desc' ? { basePrice: -1 } : { name: 1 };
  return products.find(filter, { projection: { reviews: 0 } }).sort(order).toArray();
}

export function getProduct(id) {
  return products.findOne({ _id: checkId(id), isActive: true });
}

// TODO Owner createProduct(input), updateProduct(id, input), archiveProduct(id).
