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

**Seeding clears the five application collections** in the selected database. Use a disposable local database. By default this is `paper_lanterns_dev` at `mongodb://127.0.0.1:27017`. The seed also permits `paper_lanterns_test` and a custom local port. It inserts fixed fixtures for all seven statuses, three threads and one completed-order review. The Medium Shell example totals $252 for two. Replace fixtures with validated data functions when those features land.

Configuration lives in `config/index.js`. Export environment variables in your shell to override `MONGO_URL`, `DB_NAME`, `PORT` or `SESSION_SECRET`. The default secret is random per launch. Sessions use development-only memory storage. Keep credentials out of Git.

- `npm run dev` restarts on server changes.
- `npm test` runs unit tests without MongoDB.
- `npm run test:accounts` runs account and permission checks with a local MongoDB server. It creates and removes a separate database for each run. No seed is needed.
- `node scripts/smoke.js` checks seeded pages and permissions using a temporary HTTP port. Run after seeding with the same database configuration.

## Updating a previously seeded shop

Run `npm run upgrade:choices` once on an existing database instead of reseeding. The upgrade adds Hanging, Shell, Pointsettia and Flower at $0, deactivates the two original weaves, extends the original all-size choices to Extra Large and updates the two legacy sample product styles. Orders retain their saved designs and totals. New databases get these choices from the seed.

Every product offers Small, Medium, Large and Extra Large in the builder. The listing size is the default selection only. Changing size keeps the same base price and updates which options are available. Checkout saves the chosen size. Both remote choices are free and default to No remote. The selected style is saved in the order’s style field. The existing pattern ID and snapshot fields remain compatible with earlier orders.

## Accounts and checkout integration

Use **Create account** to register a customer. Passwords require 10 or more characters and must fit within 72 UTF-8 bytes. Only the seed creates the demo owner. Sessions expire after one hour or when the local server restarts.

- **Profile** lists saved US addresses. The first one becomes the default. Add another, make it default, then remove it to see the remaining address become the default again. Address saves use AJAX with a normal HTML form fallback.
- **Access control** lives in `middleware.js`. The router protects everything under `/owner` with `requireLogin` and `requireOwner`. Mount new management routes there. Use `req.session.user` for `id` (string), `role` and `firstName`. Templates get `user` and the boolean `owner`.
- **Checkout** can call `getProfile(req.session.user.id)` from `data/users.js` for the address list. Resolve the selection with `getAddress(req.session.user.id, addressId)`. A missing or unowned address returns `null`. Copy only `fullName`, `street`, `city`, `state` and `zip` into the order snapshot so later profile changes leave orders intact.
- **Forms** that change data must include `{{> csrf}}` inside the form. For JavaScript requests, send the hidden `_csrf` field or set `X-CSRF-Token` to `document.querySelector('meta[name="csrf-token"]').content`. Use `Accept: application/json` for JSON error responses. GET requests should never change data.
- **Validation** for account forms lives in `public/js/account-fields.js`. The client, routes and data functions each run the same checks. The data layer hashes passwords with bcryptjs. Templates receive profile data without password hashes.

## Builder and checkout

Open any lantern and choose **Customize this lantern**, or go to `/builder/<product id>`. Guests can price a design; customers can order it. After seeding, the Medium Shell with Shell style, Ivory, Sea Glass and Gold, plug-in lighting and gift wrap totals **$252 for two**.

- **Pricing** lives in `data/pricing.js`. `calculatePrice(productId, design)` loads the product, the chosen options and the shop settings, then calls the pure `priceDesign`. Money is computed in cents. Use it for quotes, checkout, Pending-order edits and the seed so every total agrees.
- **Rules.** One style, one lighting choice and a free Remote or No remote selection, 1 to `maxColors` colors, optional add-ons, quantity 1 to 100. Inactive options or options outside the product's `allowedSizes` are rejected, and the builder shows them disabled with the reason. A needed-by date must be after today (shop time, New York); sooner than the product's `leadTimeDays` adds the rush fee. The highest bulk tier the quantity reaches applies, then the rush fee is taken on the discounted subtotal.
- **Routes** in `routes/builder.js`: `GET /builder/:id`, `POST /builder/:id/quote` (JSON, guests allowed), `POST /builder/:id/order` (customers only) and `GET /builder/placed/:orderId`. `/checkout` redirects to the catalog.
- **Orders** are created by `placeOrder` in `data/checkout.js` with status Pending, a `PL-#####` number and the first status history entry. Prices, customer IDs and statuses from the browser are ignored. The shipping address is copied from a saved address or a one-time address checked with the profile address rules.
- **Tests.** `npm test` covers the pricing rules. `node scripts/smoke.js` now also requests a quote, places an order as the customer and confirms the owner cannot order.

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
| Catalog | routes/catalog.js, routes/owner.js, data/products.js, customizationOptions.js and shopSettings.js | Maintain catalog, options and shop settings |
| Builder | Builder page, live AJAX quotes, rush and bulk pricing, checkout with saved or one-time addresses, order confirmation | Order edits (Workflow) should re-price with `calculatePrice` |
| Workflow | routes/orders.js and data/orders.js show scoped orders and history | Status rules, dashboard filters, tracking, edits, cancellation and reorder |
| Messages and reviews | data/messages.js, data/reviews.js and views/partials show threads, unread counts and ratings | Maintain order threads, verified reviews and photo storage |

## Shared conventions

- Register routes in `routes/index.js`. Keep database access in data modules. Import collection handles from `config/database.js`. Embed messages in orders and reviews in products.
- Import validators from `helpers.js`. checkId returns an ObjectId, checkDate returns UTC midnight, checkPrice returns dollars, checkInteger accepts inclusive bounds, and checkEmail normalizes case. Invalid inputs throw InputError. Validate browser inputs again on the server.
- Sanitize plain text with sanitizeText and render with escaped Handlebars expressions or textContent. Only the layout inserts rendered body HTML. Never trust role, price or customer ID from a form.
- Use orderScope for every order read and write. Close threads on Completed, Cancelled or Rejected. Require one review per completed order from its customer. Product and review photos use the shared Node upload helper in routes/photos.js.
- Use views/layouts/main.handlebars and public/css/main.css. Use .grid for responsive columns, .filters for form rows and .button for action links. Label inputs, preserve keyboard navigation and use descriptive image alternatives.

## Catalog

Search product names and descriptions, combine style and size with inclusive base price limits, or sort by name, price, rating, production time or newest first. Only active products appear. The URL preserves the filters for sharing. With JavaScript disabled, use **Apply filters** for the same results.

## Owner product management

Sign in as the demo owner and open **Products**. Use **Add product** to publish a listing. Select **Edit** to change a product’s name, description, style, size, base price, shipping per lantern or production time. The builder uses the saved values for future quotes. Existing order snapshots and product reviews stay intact.

- **Archive** requires confirmation and hides a product from the catalog, detail page and builder. Edit an archived listing without publishing it. Choose **Restore** to make it public again.
- With JavaScript enabled, select up to four JPEG or PNG photos of up to 3 MB each. The first image is the catalog cover. New uploads replace the gallery. Leave the file picker empty to keep existing photos or select the style illustration to reset the gallery.
- Uploads use built-in Node and browser APIs. Files are public under `public/uploads/products/` and ignored by Git. Keep that directory with its local database. Replacing a gallery or archiving a product leaves old files on disk.
- Run `npm run test:accounts` with MongoDB running to check owner permissions, product changes and image uploads in a temporary database.

## Customization options

Sign in as the owner and open **Options**. Add or edit styles, colors, lighting and add-ons. Choose at least one eligible size. Prices apply per lantern. Enter zero for colors because the builder already applies the shop’s extra-color charge.

Deactivation removes a choice from new designs. Restore it to make it available again. The owner list warns when any size lacks an active style, color or lighting choice. Customers need all three to order. Existing orders retain their original prices and option details.

Run `npm run test:accounts` to check the owner forms, size restrictions, pricing, stale checkout rejection and saved order snapshots against a temporary local database.

## Shop settings

As the owner, open **Settings** to set the maximum colors per lantern, price for each color after the first, rush fee percentage and bulk discounts. Shipping and production time remain on each product.

Use **Add tier** and **Remove** to edit the discount list. Select **Save settings** to apply all changes together. Each minimum must be a unique whole quantity from 1 through the builder limit of 100. Percentages accept 0 through 100 with up to two decimal places. Remove every tier to disable bulk discounts.

Only the highest eligible threshold applies. For example, with 5% off at 5 lanterns and 10% off at 10, an order of 12 receives 10% off. The rush fee applies to the discounted subtotal before shipping. New quotes and checkout use the saved rules. Existing order snapshots remain unchanged.

Run `npm test` for validation checks and `npm run test:accounts` for owner permissions, tier changes, quote totals and order history checks using a temporary local database.

## Order messages

Open an order from **My orders** or **Shop orders**. The owner and the customer who placed the order can exchange plain text messages up to 2,000 characters. Completed, cancelled and rejected orders keep their history and are read-only.

The navigation shows the total number of unread incoming messages. Each order has its own unread link. With JavaScript enabled, visible tabs check for updates every 15 seconds. **Refresh** checks the open thread immediately. Only incoming messages that enter the visible conversation are marked read. Without JavaScript, sending still works through a regular form, but automatic refresh and read tracking require JavaScript.

To test manually, sign in as the customer and the owner in separate browser profiles. Open PL-1042 as the customer and send a message. Check the owner’s order list for the unread badge, open the conversation and reply. Confirm that PL-1044 is read-only. Run `npm run test:accounts` for the isolated two-session checks.

## Verified product reviews

Sign in as the customer and open **My orders → PL-1044** to edit the sample review. Delete it to try publishing a fresh one. Each completed order supports one review at a time. A customer with two completed purchases of the same product may review both. The order page remains available for editing or deleting a review after the product is archived.

Choose a rating of 1–5 and write a comment of up to 2,000 characters. With JavaScript enabled, attach up to four JPEG or PNG photos of up to 3 MB each. A new set replaces the existing photos. Leave the picker empty to keep them or select **Remove all photos**. Public reviews show the first name, last initial and date. Photos are served as uploaded, so avoid sensitive images or location metadata.

Photos live in `public/uploads/reviews/` and stay out of Git. Keep that directory with its database. Replacement and deletion remove the previous review photos from local storage. The review count and average update with the review in the same MongoDB write.

Run `npm run test:accounts` for eligibility, duplicate submissions, photo replacement, removal and rating checks. Run `node scripts/smoke.js` after seeding to check the owner and customer views.
