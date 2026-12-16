import { Router } from 'express';
import ownerProducts from './ownerProducts.js';

const router = Router();
router.use('/products', ownerProducts);
for (const section of ['options', 'settings']) {
  router.get('/' + section, (req, res) => res.render('notice', {
    title: 'Manage ' + section, message: 'Owner editing tools are under development.'
  }));
}
export default router;
