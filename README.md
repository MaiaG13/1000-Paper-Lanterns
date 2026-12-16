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

**Seeding clears the five application collections** in the selected database. Use a disposable local database. By default this is `paper_lanterns_dev` at `mongodb://127.0.0.1:27017`. The seed also permits `paper_lanterns_test` and a custom local port. It places seven orders through checkout and moves them through the workflow functions, so every price and status history entry comes from the app's own rules: PL-1040 Pending (edited by the customer), PL-1041 Accepted (changed by the owner with a price adjustment), PL-1042 In Production, PL-1043 Shipped, PL-1044 Completed (with a review), PL-1045 Rejected and PL-1046 Cancelled by the customer. Three of them have message threads. The Medium Shell example totals $272 for two.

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

## Builder and checkout

Open any lantern and choose **Customize this lantern**, or go to `/builder/<product id>`. Guests can price a design; customers can order it. After seeding, the Medium Shell with Spiral Weave, Ivory, Sea Glass and Gold, plug-in lighting and gift wrap totals **$272 for two**.

- **Pricing** lives in `data/pricing.js`. `calculatePrice(productId, design)` loads the product, the chosen options and the shop settings, then calls the pure `priceDesign`. Money is computed in cents. Use it for quotes, checkout, Pending-order edits and the seed so every total agrees.
- **Rules.** One pattern and one lighting choice, 1 to `maxColors` colors, optional add-ons, quantity 1 to 100. Inactive options or options outside the product's `allowedSizes` are rejected, and the builder shows them disabled with the reason. A needed-by date must be after today (shop time, New York); sooner than the product's `leadTimeDays` adds the rush fee. The highest bulk tier the quantity reaches applies, then the rush fee is taken on the discounted subtotal.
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
| Workflow | Status rules, owner and customer dashboards, tracking, edits re-priced with `calculatePrice`, cancellation and order again | Maintain the workflow rules in `data/orders.js` |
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

Sign in as the owner and open **Options**. Add or edit patterns, colors, lighting and add-ons. Choose at least one eligible size. Prices apply per lantern. Enter zero for colors because the builder already applies the shop’s extra-color charge.

Deactivation removes a choice from new designs. Restore it to make it available again. The owner list warns when a listed size lacks an active pattern, color or lighting choice. Customers need all three to order. Existing orders retain their original prices and option details.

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

## Order workflow and dashboards

Orders move through **Pending → Accepted → In Production → Shipped → Completed**, or stop at **Rejected** or **Cancelled**. Every change, including edits and corrections, adds an entry to the order’s status history with who made it, when and a note. Completed, Rejected and Cancelled orders are closed: their message threads become read-only.

| From | Shop owner can | Customer can |
| --- | --- | --- |
| Pending | Accept (needs an estimated completion date) or reject (needs a reason) | Edit the order (re-priced) or cancel it |
| Accepted | Start production, change the estimate, change the design or price, or cancel (needs a reason) | Cancel. To change the design, ask in messages |
| In Production | Mark shipped (needs a carrier and tracking number), change the estimate, or cancel (needs a reason) | Nothing; ask in messages |
| Shipped | Mark completed or correct the tracking details | Nothing |

- **Customer dashboard** (**My orders**): active orders with a status badge, progress timeline, estimated completion or tracking number and unread messages, the default shipping address with a link to manage addresses, and the full order history filtered by status and sorted without a page reload. Closed orders have **Order again**, which opens the builder with the same design.
- **Owner dashboard** (**Shop orders**): counts of orders waiting at each step, then every order with the customer’s name. It opens on open orders. Filter by status, search by order number, customer or lantern, and sort by date placed, needed-by date or last update.
- **Order page**: timeline, dates, tracking, design, shipping address, price breakdown and the actions allowed for the signed-in role. With JavaScript, actions are sent with AJAX and the status section updates in place; without it, the forms post normally. The browser checks required dates, reasons and tracking numbers first, and the server repeats every check.
- **Edits** reuse the builder page and re-price with `calculatePrice`, so totals always match checkout. A customer can change a Pending order’s design, quantity, date, address and notes. The owner can change an Accepted order’s design and address and add a price adjustment (for example, −10 for a discount) with a reason the customer sees. The total can’t drop below $0.
- **Access**: every read and write goes through `orderScope`, so customers only ever find their own orders. Another customer’s order ID returns 404, and customer attempts at owner actions return 403. Each write also checks that the status hasn’t changed since the page was loaded, and returns 409 if it has.

To try it, sign in as the owner and open **PL-1040** to accept it, **PL-1042** to ship it, or **PL-1041** to change the design or price. Sign in as the customer to edit or cancel a pending order, or to order **PL-1044** again.

`npm test` covers the status rules, edits and dashboard filters without MongoDB. `npm run test:accounts` adds HTTP checks in `scripts/workflowChecks.js`: dashboards, every transition, edits and adjustments, access checks and CSRF, against a temporary local database.
