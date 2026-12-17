import { Router } from 'express';
import { InputError } from '../helpers.js';
import { listOwnerProducts, listProducts, sizes } from '../data/products.js';
import {
  listOwnerOptions, getOwnerOption, createOption, updateOption, setOptionActive
} from '../data/customizationOptions.js';
import { getSettings, setSizeActive } from '../data/shopSettings.js';

const router = Router();
const base = '/owner/options';
const categories = { pattern: 'Styles', color: 'Colors', lighting: 'Lighting', addOn: 'Add-ons' };
const notices = new Map([
  ['created', 'Option added'], ['edited', 'Changes saved'],
  ['deactivate', 'Option deactivated'], ['restore', 'Option restored']
]);

router.get('/', async (req, res) => {
  const options = await listOwnerOptions();
  const listings = await listOwnerProducts();
  const shop = await getSettings();
  const inactiveSizes = shop?.inactiveSizes ?? [];
  const sizeRows = [...new Set([...sizes, ...listings.map(p => p.size), ...inactiveSizes])].map(size => ({name: size, isActive: !inactiveSizes.includes(size)}));
  const groups = Object.entries(categories).map(([type, label]) => {
    const items = options.filter(item => item.type === type);
    // A design needs a style, lighting and at least one color. Add-ons are optional.
    const missing = type === 'addOn' ? [] : sizes.filter(size =>
      !items.some(item => item.isActive && item.allowedSizes.includes(size)));
    return {
      type, label, missing: missing.join(', '),
      items: items.map(item => ({ ...item, sizes: item.allowedSizes.join(', '), color: type === 'color' }))
    };
  });
  groups.push({ type: 'sizes', label: 'Sizes', missing: '', items: sizeRows, isSizeGroup: true });
  res.render('owner/options', { title: 'Customization options', groups, message: notices.get(req.query.done) });
});

async function editor(res, current, input = current ?? {}, error) {
  const selected = [].concat(input.allowedSizes ?? []);
  const activeProducts = await listProducts();
  const availableSizes = [...new Set([...sizes, ...activeProducts.map(p => p.size), ...selected])];
  res.status(error ? 400 : 200).render('owner/optionForm', {
    title: current ? 'Edit option' : 'Add option', option: input, error,
    action: current ? base + '/' + current._id + '/edit' : base + '/new',
    editing: Boolean(current), inactive: current?.isActive === false,
    types: Object.entries(categories).map(([value, label]) => ({ value, label, selected: value === input.type })),
    sizes: availableSizes.map(value => ({ value, checked: selected.includes(value) }))
  });
}

router.get('/new', (req, res) => editor(res, null, { type: req.query.type, price: 0, allowedSizes: sizes }));
router.get('/:id/edit', async (req, res, next) => {
  const current = await getOwnerOption(req.params.id);
  if (!current) return next();
  await editor(res, current);
});

router.post(['/new', '/:id/edit'], async (req, res, next) => {
  const current = req.params.id ? await getOwnerOption(req.params.id) : null;
  if (req.params.id && !current) return next();
  const input = req.body ?? {};
  try {
    if (current) {
      if (!await updateOption(current._id, input)) return next();
    } else {
      await createOption(input);
    }
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    return editor(res, current, input, error.message);
  }
  res.redirect(303, base + '?done=' + (current ? 'edited' : 'created'));
});

router.post('/sizes/:action', async (req, res, next) => {
  const { action } = req.params;
  if (!['deactivate', 'restore'].includes(action)) return next();
  if(!await setSizeActive(req.body?.size, action === 'restore')) return next();
  res.redirect(303, '/owner/options#sizes');
});

for (const action of ['deactivate', 'restore']) {
  router.post('/:id/' + action, async (req, res, next) => {
    if (!await setOptionActive(req.params.id, action === 'restore')) return next();
    res.redirect(303, base + '?done=' + action);
  });
}

export default router;
