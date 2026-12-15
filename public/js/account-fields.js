// Shared by the browser, account routes and data layer. Return only whitelisted fields.
export class FieldError extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
    this.status = 400;
  }
}

function line(raw, field, label, max) {
  const value = raw?.[field];
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max ||
      /[<>\u0000-\u001f\u007f]/u.test(value))
    throw new FieldError(field, 'Enter ' + label + ' using 1 to ' + max + ' plain-text characters.');
  return value.trim();
}

function name(raw, field, label, max = 50) {
  const value = line(raw, field, label, max);
  if (!/\p{L}/u.test(value) || !/^[\p{L}\p{M} .'’\-]+$/u.test(value))
    throw new FieldError(field, 'Use letters, spaces, apostrophes, periods or hyphens for ' + label + '.');
  return value;
}

export function credentials(raw) {
  const email = line(raw, 'email', 'your email', 254).toLowerCase();
  const parts = email.split('@');
  if (parts.length !== 2 || !/^[a-z0-9.!#$%&'*+/=?^_{|}~-]{1,64}$/i.test(parts[0]) ||
      /^\.|\.$|\.\./.test(parts[0]) || !parts[1].includes('.') ||
      !parts[1].split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)))
    throw new FieldError('email', 'Enter a valid email address.');
  const password = raw?.password;
  if (typeof password !== 'string' || !password.trim() || password.includes('\0') ||
      new TextEncoder().encode(password).length > 72)
    throw new FieldError('password', 'Enter a password of at most 72 bytes.');
  return { email, password };
}

export function registration(raw) {
  const firstName = name(raw, 'firstName', 'your first name');
  const lastName = name(raw, 'lastName', 'your last name');
  const { email, password } = credentials(raw);
  if ([...password].length < 10)
    throw new FieldError('password', 'Use at least 10 characters for your password.');
  if (password !== raw.confirmPassword)
    throw new FieldError('confirmPassword', 'The passwords do not match.');
  return { firstName, lastName, email, password };
}

const states = new Set(('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT ' +
  'NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI AA AE AP FM MH PW').split(' '));

export function addressFields(raw) {
  const label = line(raw, 'label', 'an address label', 40);
  const fullName = name(raw, 'fullName', 'the recipient’s name', 100);
  const street = line(raw, 'street', 'a street address', 150);
  const city = line(raw, 'city', 'a city', 80);
  const state = line(raw, 'state', 'a state code', 2).toUpperCase();
  const zip = line(raw, 'zip', 'a ZIP code', 10);
  if (!/[\p{L}\p{N}]/u.test(street)) throw new FieldError('street', 'Enter a street address.');
  if (!/\p{L}/u.test(city)) throw new FieldError('city', 'Enter a city.');
  if (!states.has(state)) throw new FieldError('state', 'Enter a two-letter US state or territory code.');
  if (!/^\d{5}(-\d{4})?$/.test(zip)) throw new FieldError('zip', 'Use 12345 or 12345-6789 for the ZIP code.');
  if (raw.isDefault !== undefined && ![true, false, 'on'].includes(raw.isDefault))
    throw new FieldError('isDefault', 'Invalid default address selection.');
  return { label, fullName, street, city, state, zip, isDefault: Boolean(raw.isDefault) };
}
