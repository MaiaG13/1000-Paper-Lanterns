import { ObjectId } from 'mongodb';
import { products } from '../config/database.js';
import { checkId, checkInteger, checkReview, InputError, sanitizeText } from '../helpers.js';
import { getOrder } from './orders.js';
import { getProfile } from './users.js';

export function validateReview({ rating, comment }) {
  return { rating: checkInteger(rating, 1, 5), comment: sanitizeText(comment) };
}

function fail(status, message) {
  throw Object.assign(new InputError(message), { status });
}

export async function verifiedPurchase(user, orderId) {
  if (user.role !== 'customer') fail(403, 'Only customers can review purchases.');
  const order = await getOrder(user, orderId);
  if (!order) fail(404, 'Order not found.');
  if (order.status !== 'Completed') fail(403, 'Reviews require a completed order.');
  return order;
}

export async function reviewForOrder(order) {
  const product = await products.findOne({ _id: order.productId }, {
    projection: { isActive: 1, reviews: { $elemMatch: { orderId: order._id, userId: order.customerId } } }
  });
  if (!product) return null;
  return { active: product.isActive, review: product.reviews?.[0] };
}

// Keep the embedded array and both aggregates in one atomic product update.
async function changeReviews(filter, expression) {
  const before = await products.findOneAndUpdate(filter, [
    { $set: { reviews: expression } },
    { $set: {
      reviewCount: { $size: '$reviews' },
      averageRating: { $ifNull: [{ $avg: '$reviews.rating' }, 0] }
    } }
  ], { returnDocument: 'before', projection: { reviews: 1 } });
  if (!before) fail(409, 'The review changed. Reload this order before trying again.');
  return before.reviews;
}

export async function createReview(user, orderId, input, photos = []) {
  const order = await verifiedPurchase(user, orderId);
  const profile = await getProfile(user.id);
  if (!profile) fail(404, 'Customer not found.');
  const now = new Date();
  const review = checkReview({
    _id: new ObjectId(), userId: order.customerId, orderId: order._id,
    reviewerName: profile.firstName + ' ' + profile.lastName[0] + '.',
    ...validateReview(input), photos, createdAt: now, updatedAt: now
  });
  await changeReviews({ _id: order.productId, 'reviews.userId': { $ne: order.customerId } },
    { $concatArrays: [{ $literal: [review] }, '$reviews'] });
  return review;
}

async function modifyReview(user, orderId, id, changes) {
  const order = await verifiedPurchase(user, orderId);
  const reviewId = checkId(id);
  const match = { _id: reviewId, userId: order.customerId, orderId: order._id };
  const expression = changes
    ? { $map: { input: '$reviews', as: 'r', in: { $cond: [
      { $eq: ['$$r._id', reviewId] }, { $mergeObjects: ['$$r', { $literal: changes }] }, '$$r'
    ] } } }
    : { $filter: { input: '$reviews', as: 'r', cond: { $ne: ['$$r._id', reviewId] } } };
  const previous = await changeReviews({ _id: order.productId, reviews: { $elemMatch: match } }, expression);
  return previous.find(review => review._id.equals(reviewId)).photos;
}

export function updateReview(user, orderId, id, input, photos) {
  const changes = { ...validateReview(input), updatedAt: new Date() };
  if (photos !== undefined) changes.photos = photos;
  return modifyReview(user, orderId, id, changes);
}

export function deleteReview(user, orderId, id) {
  return modifyReview(user, orderId, id, null);
}
