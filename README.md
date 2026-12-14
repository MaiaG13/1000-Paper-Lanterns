# 1000 Paper Lanterns

CS 546 team scaffold for a custom paper lantern storefront. This is a local course prototype with fictional accounts and placeholder artwork. It accepts no real orders or payments.

## Run locally

Install Node.js 22.23.5 or newer (tested on 26.10) and start a local MongoDB server on port 27017. From the repository root run

```sh
npm ci
npm run seed
npm start
```

Open http://127.0.0.1:3000 and choose **Sign in**. Both sample accounts use the local demo password `LanternDemo42!`.

| Role | Email |
| --- | --- |
| Customer | customer@example.com |
| Owner | owner@example.com |

**Seeding clears the five application collections** in the selected database. Use a disposable local database. By default this is `paper_lanterns_dev` at `mongodb://127.0.0.1:27017`. The seed also permits `paper_lanterns_test` and a custom local port. It inserts fixed fixtures for all seven statuses, three threads and one completed-order review. The Medium Shell example totals $272 for two. Replace fixtures with validated data functions when those features land.

Configuration lives in `config/index.js`. Export environment variables in your shell to override `MONGO_URL`, `DB_NAME`, `PORT` or `SESSION_SECRET`. The default secret is random per launch. Sessions use development-only memory storage. Keep credentials out of Git.

- `npm run dev` restarts on server changes.
- `npm test` runs unit tests without MongoDB.
- `node scripts/smoke.js` checks seeded pages and permissions using a temporary HTTP port. Run after seeding with the same database configuration.

## Working together

For write access, accept the team invite. Clone the repository, then use a personal feature branch. For example

```sh
git clone https://github.com/MaiaG13/1000-Paper-Lanterns.git
cd 1000-Paper-Lanterns
git switch -c your-name/catalog
```

Run the checks before pushing. Use `git push -u origin HEAD` and request a teammate review through a pull request into main. Coordinate shared file changes before merging.

| Area | Working starting point | Next work |
| --- | --- | --- |
| Accounts | routes/accounts.js, data/users.js, session login and owner checks | Registration, profile, addresses, CSRF protection before new writes |
| Catalog | routes/catalog.js, routes/owner.js, data/products.js, customizationOptions.js and shopSettings.js | Owner forms, create/edit/archive, tiers, image handling and remaining filters |
| Builder | routes/builder.js previews size-compatible options and settings | Implement data/pricing.js, quotes, checkout and immutable order snapshots |
| Workflow | routes/orders.js and data/orders.js show scoped orders and history | Status rules, dashboard filters, tracking, edits, cancellation and reorder |
| Messages and reviews | data/messages.js, data/reviews.js and views/partials show threads, unread counts and ratings | AJAX send/read, verified review CRUD, photo uploads and aggregate updates |

## Shared conventions

- Register routes in `routes/index.js`. Keep database access in data modules. Import collection handles from `config/database.js`. Embed messages in orders and reviews in products.
- Import validators from `helpers.js`. checkId returns an ObjectId, checkDate returns UTC midnight, checkPrice returns dollars, checkInteger accepts inclusive bounds, and checkEmail normalizes case. Invalid inputs throw InputError. Validate browser inputs again on the server.
- Sanitize plain text with sanitizeText and render with escaped Handlebars expressions or textContent. Only the layout inserts rendered body HTML. Never trust role, price or customer ID from a form.
- Use orderScope for every order read and write. Close threads on Completed, Cancelled or Rejected. Require one review per completed order from its customer. Confirm the course upload library policy before adding photo storage.
- Use views/layouts/main.handlebars and public/css/main.css. Use .grid for responsive columns, .filters for form rows and .button for action links. Label inputs, preserve keyboard navigation and use descriptive image alternatives.
