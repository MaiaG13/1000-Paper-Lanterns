import { Router } from 'express';
import ownerProducts from './ownerProducts.js';
import ownerOptions from './ownerOptions.js';
import ownerSettings from './ownerSettings.js';

const router = Router();
router.use('/products', ownerProducts);
router.use('/options', ownerOptions);
router.use('/settings', ownerSettings);
export default router;
