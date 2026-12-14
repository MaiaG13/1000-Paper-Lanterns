import bcrypt from 'bcryptjs';
import { users } from '../config/database.js';
import { checkEmail } from '../helpers.js';

export async function authenticate(email, password) {
  const account = await users.findOne({ email: checkEmail(email) });
  if (!account || typeof password !== 'string' || !await bcrypt.compare(password, account.hashedPassword)) return null;
  return { id: account._id.toString(), role: account.role, firstName: account.firstName };
}
// TODO Registration must always assign customer. Add saved address management.
