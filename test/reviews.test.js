import test from 'node:test';
import assert from 'node:assert/strict';
import { validateReview } from '../data/reviews.js';
import { InputError } from '../helpers.js';

test('reviews keep plain text and accept only rating and comment fields', () => {
  assert.deepEqual(validateReview({ rating: '1', comment: '<b>Gold</b> & ivory', photos: ['fake'], userId: 'fake' }),
    { rating: 1, comment: 'Gold & ivory' });
});

test('review limits reject blank text, oversized comments and non-integer ratings', () => {
  for (const rating of [0, '3.5', 6, [5], null]) {
    assert.throws(() => validateReview({ rating, comment: 'Hi' }), InputError);
  }
  for (const comment of [' ', '<script>x</script>', 'A'.repeat(2001)]) {
    assert.throws(() => validateReview({ rating: 4, comment }), InputError);
  }
});
