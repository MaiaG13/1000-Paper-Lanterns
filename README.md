# 1000 Paper Lanterns

We built this site for our CS 546 Web Programming final project at Stevens. Say you’re ordering a dozen paper lanterns for a wedding. You want to know how much it’ll cost to add a third color, whether you qualify for a bulk discount and if you’ll have to pay a rush fee. We wanted you to be able to figure that out before placing the order.

Customers can try different designs, see the price change as they go, and place an order. If they have a question about a specific order, they can message the owner right on that order’s page. The owner can also update the catalog and change how much the shop charges for things like extra colors and rush orders.

We used Node.js, Express, Handlebars, MongoDB and vanilla JavaScript. The app saves orders in MongoDB. We left payment processing out of the project.

## Running the project

You’ll need Node.js 22.23.5 or newer and MongoDB running locally on port 27017. If you downloaded the project as a zip, unzip it and open a terminal in the folder that contains `package.json`.

**Only run the seed script on a database you’re okay with resetting.** It clears all five collections in `paper_lanterns_dev` by default, then adds the sample accounts, products, options, shop settings and orders.

Run these commands from the project folder.

```sh
npm ci
npm run seed
npm start
```

Open [the site](http://127.0.0.1:3000) and click **Sign in**. After the first setup, just run `npm start` to keep your changes.

| Account | Email | Password |
| --- | --- | --- |
| Customer | customer@example.com | `LanternDemo42!` |
| Shop owner | owner@example.com | `LanternDemo42!` |

You can also create your own customer account. I’d start with the sample customer since that account already has a saved address and an order in each of the seven statuses.

## Trying it out

### Customize a lantern

Open **Medium Shell** in the catalog and click **Customize this lantern**. You can try the builder before signing in. You’ll need a customer account to place the order.

The size on the listing is the starting selection. You can pick Small, Medium, Large or Extra Large for any lantern. The base price stays the same, but some options may be unavailable for the size you pick. The four styles are Hanging, Shell, Pointsettia and Flower. Adding a remote is free.

Here’s one way to check the math with a freshly seeded database. Keep the Shell style, select Ivory, Sea Glass and Gold, then choose Plug-in LEDs and Gift Wrap. Set the quantity to 2 and leave the needed-by date blank.

| Item | Cost |
| --- | ---: |
| Medium Shell | $95 |
| Two extra colors at $2.50 each | $5 |
| Plug-in LEDs | $8 |
| Gift wrap | $6 |
| **Each lantern** | **$114** |
| Two lanterns | $228 |
| Shipping at $12 each | $24 |
| **Order total** | **$252** |

Try changing the quantity to 5 and then 10. The discount goes from 5% to 10%. Only the highest qualifying discount applies. If you need the lanterns sooner than the listed production time, the shop adds a rush fee after the discount and before shipping.

At checkout, you can use a saved address or enter one just for that order. The server recalculates the price and saves a copy of the design, total and shipping address. That way, editing a product or changing your address later won’t change an order you already placed.

### Track and manage orders

Orders move through Pending, Accepted, In Production, Shipped and Completed, or stop at Rejected or Cancelled. Every change is saved to the order’s status history with who made it, when and a note.

As the sample customer, open **My orders**. Your active orders show their progress, estimated completion date or tracking number, and any unread messages. Below them, you can filter your order history by status and sort it without reloading the page.

- Open `PL-1040` (Pending) and click **Edit order**. Change the quantity and save. The server recalculates the price with the same code as checkout.
- You can cancel a Pending or Accepted order from its page. Once production starts, you have to ask the owner in messages.
- Open a closed order, such as `PL-1044`, and click **Order again** to reopen the builder with the same design.

As the owner, open **Shop orders**. It starts with your open orders and how many are waiting at each step. You can search by order number, customer or lantern.

- Open `PL-1040` and accept it. You’ll need to pick an estimated completion date. You can also reject it, but you’ll have to give a reason.
- Open `PL-1041` (Accepted) and click **Change order** to apply a change the customer asked for. You can add a price adjustment, like `-10` for a discount, and the customer sees your reason.
- Open `PL-1042` and mark it shipped with a carrier and tracking number, then mark `PL-1043` completed.

With JavaScript on, these actions update the order page without reloading it. Customers can only open their own orders. Changing the order ID in the address bar shows “Page not found.”

### Message the owner

The easiest way to test this is to sign in as the customer in a regular browser window and as the owner in a private window. That way you can use both accounts at once.

1. As the customer, open **My orders** and send a message on `PL-1042`.
2. As the owner, go to **Shop orders** and look for the unread count next to that order.
3. Open the conversation and reply. Switch back to the customer’s window to see the response.

The page checks for messages every 15 seconds while the tab is visible. You can also click **Refresh** in the conversation. Incoming messages are marked as read when they come into view. Conversations on completed, cancelled and rejected orders are read-only.

### Leave a review

Open `PL-1044` as the sample customer. It’s a completed order with a review already attached. You can edit the rating, change the comment or add photos. To try writing a review from scratch, delete the sample review first.

Each completed order allows one review from the customer who placed it. You can see the updated rating and review count on the product page.

### Make changes as the owner

- **Products** is where you add or edit listings, set shipping costs and production times, and upload photos. Archiving a product hides it from the catalog and keeps its reviews and past orders. You can restore it later.
- **Options** lets you change styles, colors, lighting and add-ons. You can set a price and choose which sizes each option works with.
- **Settings** is where you set the color limit, the charge for each color after the first, the rush fee and the bulk discounts.

Product listings and reviews each support up to four JPEG or PNG photos, 3 MB per photo. Uploads are public and stored locally in `public/uploads/`. Git ignores that folder, so copying the database alone won’t transfer the photos.

## Notes for the team

The defaults are in [config/index.js](config/index.js). You can set `MONGO_URL`, `DB_NAME`, `PORT` and `SESSION_SECRET` in your shell. The seed script only accepts a local MongoDB server and either `paper_lanterns_dev` or `paper_lanterns_test`. Sessions last up to an hour and end when the server restarts.

If your local database still has Spiral Weave and Classic Weave, run `npm run upgrade:choices` once to update the original options without clearing your orders. Skip this if you just ran the seed script.

### Development commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Restarts the server when you edit the code. |
| `npm test` | Runs the unit tests without MongoDB. |
| `npm run test:accounts` | Tests both roles, permissions, product management, settings, messages, reviews and the order workflow. It creates and removes a temporary local database. |
| `node scripts/smoke.js` | Checks the seeded catalog, builder and checkout. This places a sample order, so run it against a seeded development database. |

### Working on a feature

Start from the latest `main` and use a separate branch for each feature. Here’s the Git workflow I use for a catalog change.

```sh
git switch main
git pull --ff-only origin main
git switch -c gyan/catalog
```

Once you’ve tested and committed your changes, run `git push -u origin HEAD` and open a pull request into `main` for a teammate to review.

Routes are registered in [routes/index.js](routes/index.js). Database calls go in [data/](data/), and shared validation goes in [helpers.js](helpers.js). Use [data/pricing.js](data/pricing.js) for quotes and checkout so both use the same math.

For new forms that change data, include `{{> csrf}}`. For AJAX requests, send the token in `X-CSRF-Token` or the `_csrf` field. Check order access with `orderScope` in [data/orders.js](data/orders.js) and use the signed-in user’s ID and role from the session.
