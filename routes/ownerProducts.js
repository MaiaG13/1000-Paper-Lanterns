import { Router, raw } from 'express';
import { InputError } from '../helpers.js';
import {
  listOwnerProducts, getOwnerProduct, createProduct, updateProduct, setProductActive, styles, sizes
} from '../data/products.js';

import { readPhotoForm, savePhotos, discardUploads } from './photos.js';

const router = Router();
const base = '/owner/products';
const notices = new Map([
  ['created', 'Product published'], ['edited', 'Changes saved'],
  ['archive', 'Product archived'], ['restore', 'Product restored']
]);

router.get('/', async (req, res) => {
  res.render('owner/products', {
    title: 'Manage products', products: await listOwnerProducts(), message: notices.get(req.query.done)
  });
});

async function editor(res, current, product = current ?? {}, error) {
  const listings = await listOwnerProducts();
  const styleSuggestions = [...new Set([...styles,...listings.map(p => p.style)])];
  const sizeSuggestions = [...new Set([...sizes,...listings.map(p => p.size)])];
  return res.status(error ? 400 : 200).render('owner/productForm', {
    title: current ? 'Edit product' : 'Add product',
    editing: Boolean(current), archived: current?.isActive === false,
    action: current ? base + '/' + current._id + '/edit' : base + '/new',
    styles: styleSuggestions, sizes: sizeSuggestions,
    images: current?.images, product, error
  });
}

router.get('/new', (req, res) => editor(res, null));
router.get('/:id/edit', async (req, res, next) => {
  const current = await getOwnerProduct(req.params.id);
  if (!current) return next();
  await editor(res, current);
});

async function save(req, res, next) {
  const current = req.params.id ? await getOwnerProduct(req.params.id) : null;
  if (req.params.id && !current) return next();
  const { input, files } = await readPhotoForm(req);
  let uploaded = [];
  try {
    if (files.length) uploaded = await savePhotos(files);
    const useArtwork = input.artwork === 'yes' || current?.images[0]?.startsWith('/public/images/');
    const images = uploaded.length ? uploaded : useArtwork ? [] : undefined;
    if (current) {
      if (!await updateProduct(current._id, input, images)) {
        await discardUploads(uploaded);
        return next();
      }
    } else {
      await createProduct(input, images);
    }
  } catch (error) {
    await discardUploads(uploaded);
    if (!(error instanceof InputError)) throw error;
    if (req.is('multipart/form-data')) return res.status(400).json({ error: error.message });
    return editor(res, current, input, error.message);
  }
  const location = base + '?done=' + (current ? 'edited' : 'created');
  if (req.is('multipart/form-data')) return res.json({ location });
  res.redirect(303, location);
}

// Owner and CSRF checks run before the larger multipart body is buffered.
const photos = raw({ type: 'multipart/form-data', limit: '13mb' });
router.post('/new', photos, save);
router.post('/:id/edit', photos, save);
for (const action of ['archive', 'restore']) {
  router.post('/:id/' + action, async (req, res, next) => {
    if (!await setProductActive(req.params.id, action === 'restore')) return next();
    res.redirect(303, base + '?done=' + action);
  });
}

export default router;
