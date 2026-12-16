import { options } from '../config/database.js';
import { checkSize, checkOptionType, checkString, checkAllowedSizes, checkPrice, checkId, sanitizeText, InputError } from '../helpers.js';

export function getOptionsForSize(size, type) {
  const filter = { isActive: true, allowedSizes: checkSize(size) };
  if (type) filter.type = checkOptionType(type);
  return options.find(filter).toArray();
}

export function optionFields(input) {
  const type = checkOptionType(input.type);
  const name = sanitizeText(checkString(input.name, 'Option name', 80), 80);
  const description = sanitizeText(checkString(input.description, 'Description', 500), 500);
  const price = checkPrice(input.price);
  if (type === 'color' && price !== 0) throw new InputError('Color pricing comes from shop settings. Enter 0.');
  const values = input.allowedSizes;
  if (!values) throw new InputError('Choose at least one lantern size.');
  const allowedSizes = checkAllowedSizes(Array.isArray(values) ? values : [values]);
  return { type, name, description, price, allowedSizes };
}

export function listOwnerOptions() {
  return options.find({}).collation({ locale: 'en', strength: 2 })
    .sort({ isActive: -1, name: 1, _id: 1 }).toArray();
}

export function getOwnerOption(id) {
  return options.findOne({ _id: checkId(id) });
}

export async function createOption(input) {
  const result = await options.insertOne({ ...optionFields(input), isActive: true, createdAt: new Date() });
  if(!result.acknowledged || !result.insertedId){throw new Error('Could not create option');}
  return result.insertedId;
}

export async function updateOption(id, input) {
  const result = await options.updateOne({ _id: checkId(id) }, { $set: optionFields(input) });
  if (!result.acknowledged){throw new Error('Could not update option');}
  return result.matchedCount === 1;
}

export async function setOptionActive(id, isActive) {
  if (typeof isActive !== 'boolean') throw new InputError('Invalid option status.');
  const result = await options.updateOne({ _id: checkId(id) }, { $set: { isActive } });
  if (!result.acknowledged){throw new Error('Could not update option status');}
  return result.matchedCount === 1;
}
