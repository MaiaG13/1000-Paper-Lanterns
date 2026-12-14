import { randomBytes } from 'node:crypto';

export const config = {
  port: Number(process.env.PORT || 3000),
  mongoUrl: process.env.MONGO_URL || 'mongodb://127.0.0.1:27017',
  dbName: process.env.DB_NAME || 'paper_lanterns_dev',
  secret: process.env.SESSION_SECRET || randomBytes(32).toString('hex')
};
