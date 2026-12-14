import { ObjectId } from 'mongodb';
import sanitizeHtml from 'sanitize-html';

export class InputError extends Error {
  status = 400;
}

export function checkString(value, field = 'Text', max = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new InputError(`${field} must contain 1 to ${max} characters.`);
  return value.trim();
}

export function checkId(value) {
  if (value instanceof ObjectId) return value;
  const id = checkString(value, 'ID');
  if (!/^[a-f\d]{24}$/i.test(id)) throw new InputError('Invalid ID.');
  return new ObjectId(id);
}

export function checkInteger(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) value = Number(value);
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new InputError(`Expected a whole number between ${min} and ${max}.`);
  return value;
}

export function checkPrice(value) {
  const raw = typeof value === 'number' ? String(value) : checkString(value, 'Price');
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) > 1e12)
    throw new InputError('Use a nonnegative dollar amount with at most two decimal places.');
  return Number(raw);
}

export function checkEmail(value) {
  const email = checkString(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))
    throw new InputError('Enter a valid email address.');
  return email;
}

export function checkDate(value) {
  const day = checkString(value, 'Date', 10);
  const date = new Date(day + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+date) ||
      date.toISOString().slice(0, 10) !== day) throw new InputError('Use a valid YYYY-MM-DD date.');
  return date;
}

// Store plain text. Always render with escaped Handlebars expressions or textContent.
export function sanitizeText(value, max = 2000) {
  const clean = sanitizeHtml(checkString(value, 'Text', max), {
    allowedTags: [], allowedAttributes: {}
  });
  return checkString(clean.replaceAll('&amp;', '&'), 'Text', max);
}
