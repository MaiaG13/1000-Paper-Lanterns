import { ObjectId } from 'mongodb';
import { settings } from '../config/database.js';
import { checkInteger, checkPrice, checkPercentage, checkBulkDiscountTiers, InputError } from '../helpers.js';

export const MAX_QUANTITY = 100;
export const getSettings = () => settings.findOne({});

function percentage(value, label) {
  if (typeof value === 'string' && /^\d+(\.\d{1,2})?$/.test(value.trim())) value = Number(value);
  if (!Number.isFinite(value) || Number(value.toFixed(2)) !== value)
    throw new InputError(label + ' must be a percentage with up to two decimal places.');
  return checkPercentage(value, label);
}

export function settingsFields(input) {
  const maxColors = checkInteger(input.maxColors, 1);
  const extraColorPrice = checkPrice(input.extraColorPrice);
  const rushFeePercent = percentage(input.rushFeePercent, 'Rush fee');
  if (!Array.isArray(input.bulkDiscountTiers)) throw new InputError('Provide a list of bulk discounts.');
  const tiers = input.bulkDiscountTiers.map(tier => ({
    minQuantity: checkInteger(tier?.minQuantity, 1, MAX_QUANTITY),
    percentOff: percentage(tier?.percentOff, 'Discount')
  }));
  const bulkDiscountTiers = checkBulkDiscountTiers(tiers).sort((a, b) => a.minQuantity - b.minQuantity);
  return { maxColors, extraColorPrice, rushFeePercent, bulkDiscountTiers };
}

export async function updateSettings(input) {
  const fields = settingsFields(input);
  // Keep the seed's ID. Concurrent first saves on an empty shop use the same ID.
  const current = await getSettings();
  const _id = current?._id ?? new ObjectId('6730c3f4e2a6d0c3f4b5a690');
  return settings.findOneAndUpdate({ _id }, { $set: { ...fields, updatedAt: new Date() } },
    { upsert: !current, returnDocument: 'after' });
}
