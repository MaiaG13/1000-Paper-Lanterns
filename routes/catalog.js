import { Router } from 'express';
import { listProducts, getProduct } from '../data/products.js';

const router = Router();
router.get('/', async (req, res) => {
  const products = await listProducts(req.query);
  res.render('catalog', { title: 'Paper lanterns', products, query: req.query });
});
router.get('/:id', async (req, res, next) => {
  const product = await getProduct(req.params.id);
  if (!product) return next();
  res.render('product', { title: product.name, product });
});
export default router;
