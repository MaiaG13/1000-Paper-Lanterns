import { options } from '../config/database.js';
import { checkString } from '../helpers.js';

export function getOptionsForSize(size, type) {
  const filter = { isActive: true, allowedSizes: checkString(size) };
  if (type) filter.type = checkString(type);
  return options.find(filter).toArray();
}
// TODO Owner createOption(input), updateOption(id, input), deactivateOption(id).
