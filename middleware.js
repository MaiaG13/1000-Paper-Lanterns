import { randomBytes, timingSafeEqual } from 'node:crypto';
import { getSessionUser } from './data/users.js';

export function notice(req, res, status, title, message) {
  res.status(status);
  if (req.accepts(['html', 'json']) === 'json') return res.json({ error: message || title });
  return res.render('notice', { status, title, message });
}

export async function loadSession(req, res, next) {
  // Re-check access after a role change, account removal or database reseed.
  if (req.session.user) {
    const user = await getSessionUser(req.session.user.id);
    if (!user) {
      return req.session.destroy(error => {
        if (error) return next(error);
        res.clearCookie('connect.sid');
        return notice(req, res, 401, 'Session expired', 'Please sign in again.');
      });
    }
    req.session.user = user;
    res.locals.user = user;
    res.locals.owner = user.role === 'owner';
  }
  next();
}

export function protectForms(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const expected = req.session.csrfToken;
    const token = req.get('X-CSRF-Token') ?? req.body?._csrf;
    if (!expected || typeof token !== 'string' || Buffer.byteLength(token) !== expected.length ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
      return notice(req, res, 403, 'Form expired', 'Reload the page and try again.');
    }
  }
  req.session.csrfToken ??= randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  next();
}

export function requireLogin(req, res, next) {
  if (req.session.user) return next();
  if (req.accepts(['html', 'json']) === 'json')
    return notice(req, res, 401, 'Sign in required', 'Please sign in again.');
  res.redirect('/login');
}

export function requireOwner(req, res, next) {
  if (req.session.user?.role !== 'owner')
    return notice(req, res, 403, 'Owner access required', 'Only the shop owner can open this page.');
  next();
}
