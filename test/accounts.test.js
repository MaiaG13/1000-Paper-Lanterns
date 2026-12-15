import test from 'node:test';
import assert from 'node:assert/strict';
import { credentials, registration, addressFields, FieldError } from '../public/js/account-fields.js';
import { registerCustomer, authenticate, saveAddress } from '../data/users.js';

const password = 'Snow Lantern 1';
const signup = {
  firstName: ' Zoë ', lastName: "O'Brien", email: ' ZOE@Example.COM ', password,
  confirmPassword: password, role: 'owner'
};
const address = {
  label: ' Work ', fullName: "Zoë O'Brien", street: '1 Example Way Apt 4',
  city: 'Hoboken', state: 'nj', zip: '07030', isDefault: 'on'
};

test('registration normalizes names and email and drops sensitive extra fields', () => {
  assert.deepEqual(registration(signup), {
    firstName: 'Zoë', lastName: "O'Brien", email: 'zoe@example.com', password
  });
  assert.equal(credentials({ ...signup, password: ' pass ' }).password, ' pass ');
});

test('registration rejects invalid fields, password mismatch and bcrypt truncation', () => {
  for (const fields of [
    { firstName: ' ' }, { lastName: '<b>Name</b>' }, { email: ['a@b.com'] },
    { email: 'a@b..com' }, { password: 'abc', confirmPassword: 'abc' },
    { confirmPassword: 'different' }, { password: 'é'.repeat(37), confirmPassword: 'é'.repeat(37) }
  ]) assert.throws(() => registration({ ...signup, ...fields }), FieldError);
});

test('addresses retain leading zeros, support ZIP+4 and reject invalid inputs', () => {
  assert.deepEqual(addressFields({ ...address, userId: 'somebody else' }), {
    ...address, state: 'NJ', isDefault: true, label: 'Work'
  });
  assert.equal(addressFields({ ...address, zip: '07030-1234' }).zip, '07030-1234');
  for (const fields of [{ state: 'ZZ' }, { city: [] }, { zip: '7030' }, { fullName: null },
    { street: '<img>' }, { isDefault: 'false' }, { label: ' ' }])
    assert.throws(() => addressFields({ ...address, ...fields }), FieldError);
});

test('data functions independently reject bad inputs before any DB call', async () => {
  await assert.rejects(registerCustomer({ ...signup, email: 'invalid' }), FieldError);
  await assert.rejects(authenticate('zoe@example.com', {}), FieldError);
  assert.throws(() => saveAddress('a'.repeat(24), { ...address, zip: '' }), FieldError);
});
