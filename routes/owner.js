import { Router } from 'express';
import ownerProducts from './ownerProducts.js';

import ownerOptions from './ownerOptions.js';

const router = Router();
router.use('/products', ownerProducts);
router.use('/options', ownerOptions);
router.get('/settings', (req, res) => res.render('notice', {
  title: 'Manage settings', message: 'Owner editing tools are under development.'
}));
export default router;
