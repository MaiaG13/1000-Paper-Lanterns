import { ObjectId } from 'mongodb';
import bcrypt from 'bcryptjs';
import { config } from './config/index.js';
import { users, settings, options, products, orders, closeDatabase } from './config/database.js';
import { createReview } from './data/reviews.js';
import { shopToday, isoDate } from './data/pricing.js';
import { styleChoices } from './data/lanternChoices.js';
import { placeOrder } from './data/checkout.js';
import { transitionOrder, editOrder } from './data/orders.js';
import { sendMessage, markRead } from './data/messages.js';
import { sizes } from './helpers.js';

const DAY = 86400000;

// Local fixtures only. Orders, messages and reviews are created through the app's data functions.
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
    ['color', 'Ivory', 0], ['color', 'Sea Glass', 0],
    ['color', 'Gold', 0], ['lighting', 'Plug-in LEDs', 8], ['addOn', 'Gift Wrap', 6],
    ['lighting', 'Battery LEDs', 0]
  ].map(([type, name, price]) => ({ _id: new ObjectId(), type, name, price, description: name,
    allowedSizes: [...sizes],
    isActive: true, createdAt: now }));
  choices.push(...styleChoices(now));
  await options.insertMany(choices);
  const catalog = [
    ['Shell', 'Medium', 95, 'A curved paper shell for a softly lit table.'],
    ['Hanging', 'Small', 38, 'A compact woven light for a bedside shelf.'],
    ['Flower', 'Large', 195, 'A wide woven lantern for a gathering.']
  ].map(([style, size, basePrice, description]) => ({ _id: new ObjectId(), name: size + ' ' + style,
    style, size, basePrice, description, leadTimeDays: 14, shippingPrice: 12,
    images: ['/public/images/' + style + '.svg'], isActive: true, averageRating: 0,
    reviewCount: 0, reviews: [], createdAt: now }));
  await products.insertMany(catalog);
  const [ivory, glass, gold, plugIn, wrap, battery] = choices;
  const style = name => choices.find(option => option.type === 'pattern' && option.name === name)._id.toString();
  const [shell, hanging, flower] = catalog;
  const buyer = { id: customer.toString(), role: 'customer' };
  const maker = { id: owner.toString(), role: 'owner' };
  const addressId = (await users.findOne({ _id: customer })).addresses[0]._id.toString();
  const ids = list => list.map(option => option._id.toString());
  const daysFrom = (days, from = now) => new Date(from.getTime() + days * DAY);
  const day = days => isoDate(daysFrom(days, shopToday(now)));

  // The Medium Shell example: $252 for two.
  const example = { patternId: style('Shell'), colorIds: ids([ivory, glass, gold]),
    lightingId: plugIn._id.toString(), addOnIds: ids([wrap]), quantity: '2' };
  const simple = { patternId: style('Hanging'), colorIds: ids([ivory]), lightingId: battery._id.toString(), quantity: '1' };
  const wedding = { patternId: style('Flower'), colorIds: ids([glass, gold]), lightingId: plugIn._id.toString(),
    remote: 'Remote', quantity: '6', neededBy: day(10), giftMessage: 'For Jamie and Ari',
    notes: 'Table centerpieces for a reception.' };

  // Orders are placed with checkout and moved through the workflow, so every price, snapshot and
  // history entry comes from the app's own rules. Fixed numbers and back-dated times keep the
  // README examples (PL-1042, PL-1044) and the dashboards realistic.
  async function place(number, product, design, placedDaysAgo) {
    const { _id } = await placeOrder(buyer, product._id, { ...design, addressId });
    const placed = daysFrom(-placedDaysAgo);
    await orders.updateOne({ _id }, { $set: { orderNumber: number, createdAt: placed, updatedAt: placed,
      'statusHistory.0.timestamp': placed } });
    return { _id, placed };
  }
  const later = (order, days) => ({ now: daysFrom(days, order.placed) });
  async function advance(order, steps) {
    for (const [status, days, input = {}] of steps) await transitionOrder(maker, order._id, status, input, later(order, days));
  }
  const accept = (order, days, lead = 14) =>
    ['Accepted', days, { estimatedCompletion: isoDate(daysFrom(lead, shopToday(daysFrom(days, order.placed)))) }];

  const pending = await place('PL-1040', hanging, simple, 1);
  await editOrder(buyer, pending._id, { ...simple, quantity: '2', addressId,
    notes: 'Two matching lights for a nursery, please.' }, later(pending, 0.1));

  const accepted = await place('PL-1041', flower, wedding, 3);
  await advance(accepted, [accept(accepted, 1, 8)]);
  await editOrder(maker, accepted._id, { ...wedding, colorIds: ids([ivory, glass, gold]), addressId,
    adjustment: '-15', adjustmentNote: 'Wedding discount for six centerpieces.' }, later(accepted, 1.5));

  const inProduction = await place('PL-1042', shell, example, 9);
  await advance(inProduction, [accept(inProduction, 1), ['In Production', 3]]);

  const shipped = await place('PL-1043', hanging, { ...simple, size: 'Medium', quantity: '3' }, 20);
  await advance(shipped, [accept(shipped, 1), ['In Production', 2],
    ['Shipped', 12, { carrier: 'USPS', trackingNumber: '9400 1000 0000 0000 0000 00' }]]);

  const completed = await place('PL-1044', shell, example, 40);
  await advance(completed, [accept(completed, 1), ['In Production', 2],
    ['Shipped', 13, { carrier: 'UPS', trackingNumber: '1Z999AA10123456784' }], ['Completed', 17]]);

  const rejected = await place('PL-1045', flower, { ...wedding, neededBy: '' }, 15);
  await advance(rejected, [['Rejected', 1, { note: 'I can’t source enough sea glass straw this month. Sorry!' }]]);

  const cancelled = await place('PL-1046', shell, example, 12);
  await advance(cancelled, [accept(cancelled, 1)]);
  await transitionOrder(buyer, cancelled._id, 'Cancelled', { note: 'Our plans changed.' }, later(cancelled, 2));

  for (const order of [accepted, inProduction, shipped]) {
    const question = await sendMessage(buyer, order._id, 'Can you use pale gold?');
    await sendMessage(maker, order._id, 'Yes, I have that shade.');
    await markRead(maker, order._id, [question._id]);
  }
  await createReview(buyer, completed._id, {
    rating: 5, comment: 'The pair looked lovely on our table.'
  });
  console.log('Loaded sample data into', config.dbName);
}

try { await seed(); } finally { await closeDatabase(); }
