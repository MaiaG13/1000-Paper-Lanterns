import { checkInteger, sanitizeText } from '../helpers.js';
export function validateReview({ rating, comment }) {
  return { rating: checkInteger(rating, 1, 5), comment: sanitizeText(comment) };
}
// TODO Require a Completed order owned by the reviewer. Derive productId from it.
// Atomically guard against duplicate orderId, update rating aggregates on every change.
