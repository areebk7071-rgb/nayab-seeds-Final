# Nayab Seeds

Online store for rare and heirloom seeds in Pakistan. Next.js 15 on Cloudflare Workers, with Cloudflare D1 (SQLite) as the database.

- Customers browse, check out as guests (cash on delivery or bank transfer), track orders, and leave reviews.
- The owner confirms every order by hand in `/admin`. Stock is reserved when an order is placed and deducted when it is confirmed.
- Prices, discounts, stock and order status are enforced by the database itself, so a bug or a forged request in the web code cannot oversell or change a price.

## Documents

| File | What it covers |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces fit together and why |
| [docs/DATABASE.md](docs/DATABASE.md) | Tables, rules enforced by the database, migrations |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Daily running: orders, stock, coupons, reviews, settings |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | First-time setup, deploying, secrets, migrations |
| [docs/GO_LIVE_CHECKLIST.md](docs/GO_LIVE_CHECKLIST.md) | Everything to finish before moving nayabseeds.com |
| [docs/PHASE1.md](docs/PHASE1.md) | Early design notes (history) |

## Commands

```
npm install
npm test                 # all server tests on a local D1 built from the real migrations
npx tsc --noEmit         # type check
npm run preview          # build and run locally on the Workers runtime
npm run deploy           # build and deploy to Cloudflare
```

`npm test` wipes `.wrangler/state` (the local database). Stop any local preview first.

## Rules this project follows

- No secret is ever in the browser code or committed to Git. Secrets are set with `wrangler secret put`.
- Prices, shipping, discounts and stock are checked on the server and by the database, never trusted from the browser.
- No real payments or real customer orders in automated tests.
- Unknown business details stay as visible placeholders (for example `[BANK_DETAILS]`) until the owner enters them in `/admin/settings`.
