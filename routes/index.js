import { Router } from 'express';
import accounts from './accounts.js';
import { requireLogin, requireOwner } from '../middleware.js';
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
// Checkout happens on each lantern's builder page (/builder/:id), so start from the catalog.
router.get('/checkout', (req, res) => res.redirect('/products'));
export default router;
