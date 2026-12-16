import { ObjectId } from 'mongodb';
import bcrypt from 'bcryptjs';
import { config } from './config/index.js';
import { users, settings, options, products, orders, closeDatabase } from './config/database.js';
import { validateReview } from './data/reviews.js';
import { priceDesign, shopToday } from './data/pricing.js';
import { sanitizeText } from './helpers.js';

// Local fixtures only. Replace snapshots with calls to checkout and workflow as they land.
async function seed() {
  if (!/^paper_lanterns_(dev|test)$/.test(config.dbName) ||
      !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(config.mongoUrl))
    throw new Error('Seed is restricted to local development and test databases.');
  const now = new Date();
  const owner = new ObjectId(), customer = new ObjectId();
  const shippingAddress = { fullName: 'Sam Sample', street: '1 Example Way', city: 'Hoboken', state: 'NJ', zip: '07030' };
  const hashedPassword = await bcrypt.hash('LanternDemo42!', 10);
  for (const collection of [orders, products, options, settings, users]) await collection.deleteMany({});
  await users.createIndex({ email: 1 }, { unique: true });
  await users.insertMany([
    { _id: owner, firstName: 'Alex', lastName: 'Sample', email: 'owner@example.com', hashedPassword,
      role: 'owner', addresses: [], createdAt: now },
    { _id: customer, firstName: 'Sam', lastName: 'Sample', email: 'customer@example.com', hashedPassword,
      role: 'customer', addresses: [{ ...shippingAddress, _id: new ObjectId(), label: 'Home', isDefault: true }], createdAt: now }
  ]);
  const shop = { maxColors: 4, extraColorPrice: 2.5, rushFeePercent: 20,
    bulkDiscountTiers: [{ minQuantity: 5, percentOff: 5 }, { minQuantity: 10, percentOff: 10 }], updatedAt: now };
  await settings.insertOne(shop);
  const choices = [
    ['pattern', 'Spiral Weave', 10], ['color', 'Ivory', 0], ['color', 'Sea Glass', 0],
    ['color', 'Gold', 0], ['lighting', 'Plug-in LEDs', 8], ['addOn', 'Gift Wrap', 6],
    ['lighting', 'Battery LEDs', 0], ['pattern', 'Classic Weave', 0]
  ].map(([type, name, price]) => ({ _id: new ObjectId(), type, name, price, description: name,
    allowedSizes: name === 'Spiral Weave' ? ['Medium', 'Large'] : ['Small', 'Medium', 'Large'],
    isActive: true, createdAt: now }));
  await options.insertMany(choices);
  const catalog = [
    ['Shell', 'Medium', 95, 'A curved paper shell for a softly lit table.'],
    ['Nightlight', 'Small', 38, 'A compact woven light for a bedside shelf.'],
    ['Centerpiece', 'Large', 195, 'A wide woven lantern for a gathering.']
  ].map(([style, size, basePrice, description]) => ({ _id: new ObjectId(), name: size + ' ' + style,
    style, size, basePrice, description, leadTimeDays: 14, shippingPrice: 12,
    images: ['/public/images/' + style + '.svg'], isActive: true, averageRating: 0,
    reviewCount: 0, reviews: [], createdAt: now }));
  await products.insertMany(catalog);
  const [pattern, ivory, glass, gold, lighting, wrap] = choices;
  const [product] = catalog;
  // Priced by the same code as checkout: the Medium Shell example totals $272 for two.
  const { customization, priceBreakdown } = priceDesign(product, choices, shop, {
    patternId: pattern._id, colorIds: [ivory._id, glass._id, gold._id], lightingId: lighting._id,
    addOnIds: [wrap._id], quantity: 2, neededBy: null, giftMessage: '' }, shopToday(now));
  const flow = ['Pending', 'Accepted', 'In Production', 'Shipped', 'Completed'];
  const samples = [...flow, 'Rejected', 'Cancelled'].map((status, i) => {
    const shipped = i === 3 || i === 4;
    const history = i < flow.length ? flow.slice(0, i + 1) : ['Pending', status];
    return {
      _id: new ObjectId(), orderNumber: 'PL-' + (1040 + i), customerId: customer, productId: product._id,
      customization, quantity: 2, neededBy: null, notes: '', shippingAddress, priceBreakdown,
      status, estimatedCompletion: history.includes('Accepted') ? now : null,
      carrier: shipped ? 'Demo Post' : null, trackingNumber: shipped ? 'TEST-' + i : null,
      statusHistory: history.map((step, index) => ({ _id: new ObjectId(), status: step,
        changedBy: index ? owner : customer, changedByRole: index ? 'owner' : 'customer',
        note: ['Rejected', 'Cancelled'].includes(step) ? 'Materials unavailable' : null, timestamp: now })),
      messages: [], createdAt: now, updatedAt: now
    };
  });
  await orders.insertMany(samples);
  for (const order of samples.slice(1, 4)) {
    await orders.updateOne({ _id: order._id }, { $push: { messages: { $each: [
      { _id: new ObjectId(), senderId: customer, senderRole: 'customer',
        text: sanitizeText('Can you use pale gold?'), sentAt: now, isRead: true },
      { _id: new ObjectId(), senderId: owner, senderRole: 'owner',
        text: sanitizeText('Yes, I have that shade.'), sentAt: now, isRead: false }
    ] } } });
  }
  const review = { _id: new ObjectId(), userId: customer, reviewerName: 'Sam S.', orderId: samples[4]._id,
    ...validateReview({ rating: 5, comment: 'The pair looked lovely on our table.' }),
    photos: [], createdAt: now, updatedAt: now };
  await products.updateOne({ _id: product._id }, { $push: { reviews: review }, $set: { averageRating: 5, reviewCount: 1 } });
  console.log('Loaded sample data into', config.dbName);
}

try { await seed(); } finally { await closeDatabase(); }
