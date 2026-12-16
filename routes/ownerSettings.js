import { Router } from 'express';
import { getSettings, updateSettings, MAX_QUANTITY } from '../data/shopSettings.js';
import { InputError } from '../helpers.js';

const router = Router();

function render(res, shop, { saved, error } = {}) {
  res.status(error ? 400 : 200).render('owner/settings', {
    title: 'Shop settings', shop, maxQuantity: MAX_QUANTITY, saved, error
  });
}

router.get('/', async (req, res) => {
  const shop = await getSettings();
  render(res, shop ?? { bulkDiscountTiers: [] }, { saved: req.query.saved === '1' });
});

// Repeated form names arrive as arrays, a single row arrives as two strings.
function rows(body) {
  const quantities = [].concat(body.minQuantity ?? []);
  const discounts = [].concat(body.percentOff ?? []);
  return Array.from({ length: Math.max(quantities.length, discounts.length) }, (_, i) => ({
    minQuantity: quantities[i], percentOff: discounts[i]
  }));
}

router.post('/', async (req, res) => {
  const body = req.body ?? {};
  const shop = {
    maxColors: body.maxColors, extraColorPrice: body.extraColorPrice,
    rushFeePercent: body.rushFeePercent, bulkDiscountTiers: rows(body)
  };
  // Add/remove also works as a normal form submission with JavaScript disabled.
  if (body.action === 'add') {
    shop.bulkDiscountTiers.push({});
    return render(res, shop);
  }
  if (typeof body.action === 'string' && /^remove-\d+$/.test(body.action)) {
    shop.bulkDiscountTiers.splice(Number(body.action.slice(7)), 1);
    return render(res, shop);
  }
  try {
    const saved = await updateSettings(shop);
    if (!saved) return render(res, shop, { error: 'Settings changed during the save. Reload and try again.' });
    res.redirect(303, '/owner/settings?saved=1');
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    render(res, shop, { error: error.message });
  }
});

export default router;
