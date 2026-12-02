# Phase 1: security and order integrity (Cloudflare D1)

Status: built and tested locally. Not deployed. Storefront pages still read Supabase until Phase 2/3.

## What was added
- `migrations/0001_init.sql`: D1 schema. Stock, price and status rules are DB constraints and triggers.
- `lib/server/*`: order creation, order tracking, admin actions, Cloudflare Access token check, Turnstile check, rate limiting.
- `app/api/*`: route handlers (`POST /api/orders`, `POST /api/orders/track`, `GET /api/admin/orders`, `POST /api/admin/orders/[id]/status`, `POST /api/admin/stock`).
- `wrangler.jsonc`: `DB` binding (database_id is a placeholder until you create the database).
- `jose` dependency (token signature check).

## Stock rule (as requested: manual approval, applied automatically)
1. Customer places order: units are reserved (`stock_reserved`). Shoppers see on-hand minus reserved.
2. Admin confirms: units leave `stock_on_hand` and the reservation is released, automatically, in one transaction.
3. Admin cancels before confirming: reservation released. Cancel after confirming: units return to `stock_on_hand`.

## Not invented (placeholders)
Shipping zones and fees are empty: add them in admin. Orders cannot be placed until a zone exists.

## Not done yet
Storefront/checkout not wired to these endpoints (Phase 4), admin UI still the old Supabase one, coupons, reviews, bank-transfer proof, product images on R2.

## Tests
`tests/phase1.test.ts` runs against a local D1 built from the real migration. Run `npm run test:phase1`.
