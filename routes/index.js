import { Router } from 'express';
import accounts, { requireLogin, requireOwner } from './accounts.js';
import catalog from './catalog.js';
import builder from './builder.js';
import orders from './orders.js';
import owner from './owner.js';

const router = Router();
router.get('/', (req, res) => res.redirect('/products'));
router.use(accounts);
router.use('/products', catalog);
router.use('/builder', builder);
router.use('/orders', requireLogin, orders);
router.use('/owner', requireLogin, requireOwner, owner);
for (const path of ['/signup', '/profile', '/checkout']) {
  router.get(path, (req, res) => res.render('notice', { title: 'Under development', message: path.slice(1) }));
}
export default router;
