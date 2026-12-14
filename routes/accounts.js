import { Router } from 'express';
import { authenticate } from '../data/users.js';

export function requireLogin(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  next();
}
export function requireOwner(req, res, next) {
  if (req.session.user?.role !== 'owner') return res.status(403).render('notice', { title: 'Owner access required' });
  next();
}

const router = Router();
router.get('/login', (req, res) => res.render('login', { title: 'Sign in' }));
router.post('/login', async (req, res, next) => {
  const user = await authenticate(req.body?.email, req.body?.password);
  if (!user) return res.status(401).render('login', { title: 'Sign in', error: 'Check your email and password.' });
  req.session.regenerate(err => {
    if (err) return next(err);
    req.session.user = user;
    res.redirect('/orders');
  });
});
router.post('/logout', (req, res, next) => req.session.destroy(err => err ? next(err) : res.redirect('/')));
export default router;
