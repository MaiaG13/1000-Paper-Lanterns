import express from 'express';
import session from 'express-session';
import { engine } from 'express-handlebars';
import { pathToFileURL } from 'node:url';
import { config } from './config/index.js';
import routes from './routes/index.js';
import { InputError } from './helpers.js';

export const app = express();
app.disable('x-powered-by');
app.engine('handlebars', engine({ helpers: { money: value => '$' + value.toFixed(2) } }));
app.set('view engine', 'handlebars');
app.use((req, res, next) => {
  res.set('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
app.use('/public', express.static('public'));
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(session({ secret: config.secret, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 3600000 } }));
app.use((req, res, next) => {
  res.locals.user = req.session.user;
  res.locals.owner = req.session.user?.role === 'owner';
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(routes);
app.use((req, res) => res.status(404).render('notice', { title: 'Page not found' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).render('notice', { title: err instanceof InputError ? err.message :
    status >= 500 ? 'Service unavailable' : 'Invalid request' });
});

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  app.listen(config.port, '127.0.0.1', () => console.log('http://127.0.0.1:' + config.port));
}
