# Architecture

```
Browser ──► Cloudflare (Access on /admin) ──► Worker (Next.js via OpenNext) ──► D1 database
                                                  │
                                                  └─► Turnstile (bot check, server side)
```

## Pieces

- **Next.js 15 (React 19)** renders the shop and the admin. Built for Workers with `@opennextjs/cloudflare`. Config: `wrangler.jsonc`, `open-next.config.ts`.
- **D1** is the only database. It is reached only from server code (`getCloudflareContext().env.DB`); the browser never talks to it.
- **Cloudflare Access** (Zero Trust, free plan) protects the admin. The Worker also checks the signed token Access adds to each request (`lib/server/access.ts`: signature, issuer, audience, expiry) and an exact-email allowlist (`ADMIN_EMAILS`). If either check fails, the admin API answers 401.
- **Turnstile** blocks bots on checkout, order tracking and reviews. If the check cannot run, the request is refused (fails closed).
- **Rate limits** are kept in D1 (`lib/server/ratelimit.ts`), keyed by a hash of the IP, never the raw IP.

## Code map

| Folder | Purpose |
|---|---|
| `app/` | Pages and API routes (`app/api/*`, admin API under `app/api/admin/*`) |
| `lib/server/` | All server-only logic: orders, catalog, coupons, reviews, settings, access, turnstile |
| `components/` | UI components; `components/admin/` for the dashboard |
| `migrations/` | The database schema, applied in order |
| `tests/` | Server tests (run on a local D1 with the real migrations) |
| `seed/` | Test data and the pre-launch cleanup script |

## Design decisions

1. **Rules live in the database.** Stock reservation, price snapshots, valid status changes and coupon discounts are triggers and constraints. Even a bug in the app cannot break them (tested by bypassing the app code).
2. **Admin confirms every order.** Placing an order only reserves stock; confirming deducts it.
3. **Money is whole rupees** (integers). No decimals, no rounding surprises.
4. **Idempotent checkout.** Each submit carries a key, so a double click never creates two orders.
5. **Shop details are editable without redeploying** (`site_settings`), but only a fixed list of keys. Nothing secret is stored there.

## Search and security

- Only `www.nayabseeds.com` (or the bare domain) is indexable. Any other address, including the workers.dev preview, is noindex with a disallow-all robots file and empty sitemap (`lib/site.ts`, `isPublicHost`).
- Security headers on every response: nosniff, no framing, referrer policy, permissions policy, HSTS.
- Shop text placed in page data is escaped so it cannot close the script tag (`lib/seo.ts`).

## Known limits

- No Content-Security-Policy yet (Turnstile and Next inline scripts need a nonce setup).
- Product images are plain https links; there is no upload feature yet.
- Access covers the whole workers.dev Worker today. On the custom domain, Access is limited to `/admin` and `/api/admin`.
