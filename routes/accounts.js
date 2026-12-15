import { Router } from 'express';
import { authenticate, registerCustomer, getProfile, getAddress, saveAddress,
  setDefaultAddress, removeAddress } from '../data/users.js';
import { checkId, InputError } from '../helpers.js';
import { credentials, registration, addressFields, FieldError } from '../public/js/account-fields.js';
import { requireLogin } from '../middleware.js';
export { requireLogin, requireOwner } from '../middleware.js';

const router = Router();
function guestOnly(req, res, next) {
  if (req.session.user) return res.redirect('/profile');
  next();
}

function signIn(req, res, next, user, destination) {
  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.user = user;
    req.session.save(err => err ? next(err) : res.redirect(destination));
  });
}

// Redisplay text fields only. Never echo credentials or nested JSON into the form.
function formValues(raw, names) {
  const values = {};
  for (const name of names) {
    if (typeof raw?.[name] === 'string') values[name] = raw[name];
  }
  return values;
}

function formError(req, res, error, view, options) {
  if (!(error instanceof FieldError || error instanceof InputError)) throw error;
  res.status(error.status);
  if (req.accepts(['html', 'json']) === 'json') return res.json({ error: error.message });
  return res.render(view, { ...options, error: error.message });
}

const login = { title: 'Sign in' };
const signup = { title: 'Create account', signup: true };
router.get('/login', guestOnly, (req, res) => res.render('login', login));
router.get('/signup', guestOnly, (req, res) => res.render('login', signup));

router.post('/login', guestOnly, async (req, res, next) => {
  const { email } = formValues(req.body, ['email']);
  try {
    const input = credentials(req.body);
    const user = await authenticate(input.email, input.password);
    if (!user) return res.status(401).render('login', {
      ...login, email, error: 'Check your email and password.'
    });
    signIn(req, res, next, user, '/orders');
  } catch (error) {
    return formError(req, res, error, 'login', { ...login, email });
  }
});

router.post('/signup', guestOnly, async (req, res, next) => {
  const values = formValues(req.body, ['firstName', 'lastName', 'email']);
  try {
    registration(req.body);
    const user = await registerCustomer(req.body);
    signIn(req, res, next, user, '/profile');
  } catch (error) {
    return formError(req, res, error, 'login', { ...signup, ...values });
  }
});

router.post('/logout', (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie('connect.sid');
    res.redirect('/');
  });
});

router.use('/profile', requireLogin);
router.get('/profile', async (req, res, next) => {
  const profile = await getProfile(checkId(req.session.user.id));
  if (!profile) return next();
  res.render('profile', { title: 'My profile', profile });
});

const base = '/profile/addresses';
function addressForm(id, address) {
  return { title: id ? 'Edit address' : 'Add address', action: id ? base + '/' + id : base, address };
}

router.get(base + '/new', (req, res) => res.render('address', addressForm(null)));
router.get(base + '/:id/edit', async (req, res, next) => {
  const id = checkId(req.params.id);
  const address = await getAddress(req.session.user.id, id);
  if (!address) return next();
  res.render('address', { ...addressForm(id, address), currentDefault: address.isDefault });
});

router.post([base, base + '/:id'], async (req, res, next) => {
  const id = req.params.id === undefined ? null : checkId(req.params.id);
  try {
    const address = addressFields(req.body);
    if (!await saveAddress(req.session.user.id, address, id)) return next();
    if (req.accepts(['html', 'json']) === 'json') return res.json({ saved: true });
    res.redirect(303, '/profile');
  } catch (error) {
    const values = formValues(req.body, ['label', 'fullName', 'street', 'city', 'state', 'zip']);
    values.isDefault = req.body?.isDefault === 'on';
    return formError(req, res, error, 'address', addressForm(id, values));
  }
});

for (const [action, change] of [['default', setDefaultAddress], ['delete', removeAddress]]) {
  router.post(base + '/:id/' + action, async (req, res, next) => {
    const id = checkId(req.params.id);
    if (!await change(req.session.user.id, id)) return next();
    res.redirect(303, '/profile');
  });
}

export default router;
