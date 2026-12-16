import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';
import { users } from '../config/database.js';
import * as helper from '../helpers.js';
import { credentials, registration, addressFields } from '../public/js/account-fields.js';

function sessionUser(account) {
  if (!account || !['customer', 'owner'].includes(account.role)) return null;
  return { id: account._id.toString(), role: account.role, firstName: account.firstName };
}

export async function getSessionUser(id) {
  return sessionUser(await users.findOne({ _id: helper.checkId(id) }, { projection: { role: 1, firstName: 1 } }));
}

export async function registerCustomer(raw) {
  const input = registration(raw);
  const firstName = helper.checkName(input.firstName, "First name");
  const lastName = helper.checkName(input.lastName, "Last name");
  const email = helper.checkEmail(input.email);
  const password = input.password;
  const account = {
    _id: new ObjectId(), firstName, lastName,
    email, hashedPassword: await bcrypt.hash(password, 12),
    role: 'customer', addresses: [], createdAt: new Date()
  };
  try {
    const result = await users.insertOne(account);
    if (!result.acknowledged || !result.insertedId?.equals(account._id)) {
      throw new Error('Could not create account.');
    }
  } catch (error) {
    if (error.code !== 11000) throw error;
    const duplicate = new helper.InputError('This email is already registered. Try signing in.');
    duplicate.status = 409;
    throw duplicate;
  }
  return sessionUser(account);
}

export async function authenticate(email, password) {
  const input = credentials({ email, password });
  const account = await users.findOne({ email: helper.checkEmail(input.email) });
  if (!account || !await bcrypt.compare(input.password, account.hashedPassword)) return null;
  return sessionUser(account);
}

export function getProfile(userId) {
  return users.findOne({ _id: helper.checkId(userId) }, {
    projection: { firstName: 1, lastName: 1, email: 1, role: 1, addresses: 1 }
  });
}

export async function getAddress(userId, addressId) {
  const id = helper.checkId(addressId);
  const profile = await getProfile(userId);
  return profile?.addresses.find(address => address._id.equals(id)) ?? null;
}

// Compare the original array at write time so concurrent tabs cannot overwrite one another.
async function updateAddresses(userId, addressId, change) {
  const id = addressId === null ? null : helper.checkId(addressId);
  const profile = await getProfile(userId);
  if (!profile) return false;
  const addresses = [...profile.addresses];
  const index = id ? addresses.findIndex(address => address._id.equals(id)) : -1;
  if (id && index === -1) return false;
  change(addresses, index);
  if (addresses.length && !addresses.some(address => address.isDefault))
    addresses[0] = { ...addresses[0], isDefault: true };
  const result = await users.updateOne({ _id: profile._id, addresses: profile.addresses },
    { $set: { addresses } });
  if (!result.acknowledged) {
    throw new Error("Could not verify that the address change was saved.");
  }
  if (!result.matchedCount) {
    const conflict = new helper.InputError('Your addresses changed in another tab. Reload your profile and try again.');
    conflict.status = 409;
    throw conflict;
  }
  return true;
}

function makeDefault(addresses, index) {
  addresses.forEach((address, i) => {
    addresses[i] = { ...address, isDefault: i === index };
  });
}

export function saveAddress(userId, raw, addressId = null) {
  const fields = addressFields(raw);

  return updateAddresses(userId, addressId, (addresses, index) => {
    const previous = addresses[index];

    const entry = helper.checkAddress({ ...fields, _id: previous?._id ?? new ObjectId() });
    if (previous) addresses[index] = entry;
    else addresses.push(entry);
    if (fields.isDefault || previous?.isDefault) makeDefault(addresses, previous ? index : addresses.length - 1);
  });
}

export function setDefaultAddress(userId, addressId) {
  return updateAddresses(userId, helper.checkId(addressId), makeDefault);
}

export function removeAddress(userId, addressId) {
  return updateAddresses(userId, helper.checkId(addressId), (addresses, index) => addresses.splice(index, 1));
}