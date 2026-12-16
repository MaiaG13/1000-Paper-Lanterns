import { Router, raw } from 'express';
import { verifiedPurchase, createReview, updateReview, deleteReview } from '../data/reviews.js';
import { InputError } from '../helpers.js';
import { readPhotoForm, savePhotos, discardUploads } from './photos.js';

const router = Router();
const multipart = raw({ type: 'multipart/form-data', limit: '13mb' });

// Check eligibility before buffering customer uploads. The data layer rechecks at save time.
async function authorizeUpload(req, res, next) {
  if (req.is('multipart/form-data')) await verifiedPurchase(req.session.user, req.params.id);
  next();
}

function complete(req, res, action) {
  const location = '/orders/' + req.params.id + '?review=' + action + '#your-review';
  if (req.accepts(['html', 'json']) === 'json') return res.json({ location });
  res.redirect(303, location);
}

router.post(['/:id/reviews', '/:id/reviews/:reviewId/edit'], authorizeUpload, multipart, async (req, res) => {
  const { input, files } = await readPhotoForm(req);
  if (files.length && input.removePhotos === 'yes') throw new InputError('Choose replacement photos or remove all photos.');
  const uploaded = await savePhotos(files, 'reviews');
  const { id, reviewId } = req.params;
  let oldPhotos;
  try {
    if (reviewId) {
      const replacement = uploaded.length || input.removePhotos === 'yes' ? uploaded : undefined;
      const previous = await updateReview(req.session.user, id, reviewId, input, replacement);
      if (replacement) oldPhotos = previous;
    } else {
      await createReview(req.session.user, id, input, uploaded);
    }
  } catch (error) {
    await discardUploads(uploaded);
    throw error;
  }
  if (oldPhotos) await discardUploads(oldPhotos);
  complete(req, res, reviewId ? 'updated' : 'created');
});

router.post('/:id/reviews/:reviewId/delete', async (req, res) => {
  const photos = await deleteReview(req.session.user, req.params.id, req.params.reviewId);
  await discardUploads(photos);
  complete(req, res, 'deleted');
});

export default router;
