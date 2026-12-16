import { Router } from 'express';
import { listProducts, getProduct, styles, sizes, sorts } from '../data/products.js';

const router = Router();
router.get('/', async (req, res) => {
  const query = req.query;
  const products = await listProducts(query);
  const choices = (values, selected) => values.map(value => ({ value, selected: value === selected }));
  const results = { products, count: products.length, single: products.length === 1 };
  if (req.get('X-Catalog-Results') === '1') {
    return res.render('partials/catalogResults', { ...results, layout: false });
  }
  res.render('catalog', {
    title: 'Paper lanterns', query, ...results,
    styles: choices(styles, query.style), sizes: choices(sizes, query.size),
    sorts: Object.entries(sorts).map(([value, { label }]) => ({ value, label, selected: value === query.sort }))
  });
});
router.get('/:id', async (req, res, next) => {
  const product = await getProduct(req.params.id);
  if (!product) return next();
  res.render('product', {
    title: product.name, product,
    photos: product.images.map((src, i) => ({ src, number: i + 1 })),
    rating: product.averageRating.toFixed(1),
    oneDay: product.leadTimeDays === 1,
    oneReview: product.reviewCount === 1
  });
});
export default router;
