import express from 'express';
import session from 'express-session';
import { engine } from 'express-handlebars';
import { pathToFileURL } from 'node:url';
import { config } from './config/index.js';
import { connectDatabase, closeDatabase } from './config/database.js';
import routes from './routes/index.js';
import { InputError } from './helpers.js';
import { FieldError } from './public/js/account-fields.js';
import { loadSession, protectForms, notice } from './middleware.js';

export const app = express();
app.disable('x-powered-by');
// Negative amounts (owner price adjustments) show as −$15.00, matching the discount row.
app.engine('handlebars', engine({ helpers: { money: value => (value < 0 ? '−$' : '$') + Math.abs(value).toFixed(2) } }));
app.set('view engine', 'handlebars');
app.use((req, res, next) => {
  res.set('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
app.use('/public', express.static('public'));
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(session({ secret: config.secret, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 3600000 } }));
app.use(protectForms, loadSession);
app.use(routes);
app.use((req, res) => notice(req, res, 404, 'Page not found',
  'We couldn’t find that page. Check the link or return to the catalog.'));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) {
    console.error(err.name, err.code);
    return notice(req, res, status, 'Service unavailable', 'Something went wrong. Please try again later.');
  }
  const message = err instanceof InputError || err instanceof FieldError ? err.message :
    'Check the information you entered and try again.';
  return notice(req, res, status, 'Invalid request', message);
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await connectDatabase();
    const server = app.listen(config.port, '127.0.0.1', error => {
      if (error) {
        console.error('Could not start the server:', error.code);
        process.exitCode = 1;
        return closeDatabase();
      }
      console.log('http://127.0.0.1:' + server.address().port);
    });
    const stop = () => server.close(() => closeDatabase());
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    console.error('Check the MongoDB connection and unique email index:', error.name, error.code);
    await closeDatabase();
    process.exitCode = 1;
  }
}
