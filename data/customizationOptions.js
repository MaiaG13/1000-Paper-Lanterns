import { options } from '../config/database.js';
import { checkString, checkOptionType, checkAllowedSizes, checkPrice, checkId, sanitizeText, InputError } from '../helpers.js';

export function getOptionsForSize(size, type) {
  const filter = { isActive: true, allowedSizes: checkString(size) };
  if (type) filter.type = checkString(type);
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
  return result.insertedId;
}

export async function updateOption(id, input) {
  const result = await options.updateOne({ _id: checkId(id) }, { $set: optionFields(input) });
  return result.matchedCount === 1;
}

export async function setOptionActive(id, isActive) {
  if (typeof isActive !== 'boolean') throw new InputError('Invalid option status.');
  const result = await options.updateOne({ _id: checkId(id) }, { $set: { isActive } });
  return result.matchedCount === 1;
}
