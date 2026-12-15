import { MongoClient } from 'mongodb';
import { config } from './index.js';

const client = new MongoClient(config.mongoUrl, { serverSelectionTimeoutMS: 3000 });
const db = client.db(config.dbName);
export const users = db.collection('users');
export const products = db.collection('products');
export const options = db.collection('customizationOptions');
export const settings = db.collection('shopSettings');
export const orders = db.collection('orders');

export async function connectDatabase() {
  await client.connect();
  // Enforce uniqueness even when starting with an empty, unseeded database.
  await users.createIndex({ email: 1 }, { unique: true });
}
export const closeDatabase = () => client.close();
