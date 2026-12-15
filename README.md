# 1000 Paper Lanterns

CS 546 team scaffold for a custom paper lantern storefront. This is a local course prototype with fictional accounts and placeholder artwork. It accepts no real orders or payments.

## Run locally

Install Node.js 22.23.5 or newer (tested on Node 24 and 26) and start a local MongoDB server on port 27017. From the repository root run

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
- `npm run test:accounts` runs account and permission checks with a local MongoDB server. It creates and removes a separate database for each run. No seed is needed.
- `node scripts/smoke.js` checks seeded pages and permissions using a temporary HTTP port. Run after seeding with the same database configuration.

## Accounts and checkout integration

Use **Create account** to register a customer. Passwords require 10 or more characters and must fit within 72 UTF-8 bytes. Only the seed creates the demo owner. Sessions expire after one hour or when the local server restarts.

- **Profile** lists saved US addresses. The first one becomes the default. Add another, make it default, then remove it to see the remaining address become the default again. Address saves use AJAX with a normal HTML form fallback.
- **Access control** lives in `middleware.js`. The router protects everything under `/owner` with `requireLogin` and `requireOwner`. Mount new management routes there. Use `req.session.user` for `id` (string), `role` and `firstName`. Templates get `user` and the boolean `owner`.
- **Checkout** can call `getProfile(req.session.user.id)` from `data/users.js` for the address list. Resolve the selection with `getAddress(req.session.user.id, addressId)`. A missing or unowned address returns `null`. Copy only `fullName`, `street`, `city`, `state` and `zip` into the order snapshot so later profile changes leave orders intact.
- **Forms** that change data must include `{{> csrf}}` inside the form. For JavaScript requests, send the hidden `_csrf` field or set `X-CSRF-Token` to `document.querySelector('meta[name="csrf-token"]').content`. Use `Accept: application/json` for JSON error responses. GET requests should never change data.
- **Validation** for account forms lives in `public/js/account-fields.js`. The client, routes and data functions each run the same checks. The data layer hashes passwords with bcryptjs. Templates receive profile data without password hashes.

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
| Accounts | Registration, login, sessions, role checks, profile, addresses and CSRF protection | Use the saved address lookup at checkout and include the CSRF token in new forms |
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
