import { Router } from 'express';
import { getProduct } from '../data/products.js';
import { getOptionsForSize } from '../data/customizationOptions.js';
import { getSettings } from '../data/shopSettings.js';

const router = Router();
router.get('/:id', async (req, res, next) => {
  const product = await getProduct(req.params.id);
  if (!product) return next();
  res.render('builder', { title: 'Customize ' + product.name,
    options: await getOptionsForSize(product.size), settings: await getSettings() });
});
export default router;
