import { Router } from 'express';
import { listProducts, getProduct, styles, sizes, sorts } from '../data/products.js';

const router = Router();
router.get('/', async (req, res) => {
  const query = req.query;
  const products = await listProducts(query);
  const activeProducts = await listProducts();
  const choices = (values, selected) => values.map(value => ({ value, selected: value === selected }));
  const sizesByStyle = new Map();
  for (const product of activeProducts) {
    if (!sizesByStyle.has(product.style)) sizesByStyle.set(product.style, new Set());
    sizesByStyle.get(product.style).add(product.size);
  }
  for (const item of products)
  {
    item.rating = item.averageRating.toFixed(1);

    const count = sizesByStyle.get(item.style)?.size ?? 0;
    item.sizes = count === 4 ? `All four sizes` : count > 1 ? `${count} sizes` : count === 1 ? '1 size' : '';
  }
  const results = { products, count: products.length, single: products.length === 1 };
  if (req.get('X-Catalog-Results') === '1') {
    return res.render('partials/catalogResults', { ...results, layout: false });
  }
  res.render('catalog', {
    title: 'Paper lanterns', query, ...results,
    styles: choices([...new Set(activeProducts.map(p => p.style))].sort(), query.style),
    sizes: choices([...new Set(activeProducts.map(p => p.size))].sort(), query.size),
    sorts: Object.entries(sorts).map(([value, { label }]) => ({ value, label, selected: value === query.sort }))
  });
});
router.get('/:id', async (req, res, next) => {
  const product = await getProduct(req.params.id);
  if (!product) return next();
  for (const review of product.reviews) {
    review.mine = review.userId.toString() === req.session.user?.id;
    review.date = review.createdAt.toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'America/New_York' });
  }
  res.render('product', {
    title: product.name, product,
    photos: product.images.map((src, i) => ({ src, number: i + 1 })),
    rating: product.averageRating.toFixed(1),
    oneDay: product.leadTimeDays === 1,
    oneReview: product.reviewCount === 1
  });
});
export default router;
