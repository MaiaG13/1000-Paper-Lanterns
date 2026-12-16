import { upgradeChoices } from '../data/lanternChoices.js';
import { closeDatabase } from '../config/database.js';
import { config } from '../config/index.js';

try {
  await upgradeChoices();
  console.log('Updated lantern choices in', config.dbName);
} finally {
  await closeDatabase();
}
