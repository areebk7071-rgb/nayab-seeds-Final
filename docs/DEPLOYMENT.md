# Deployment

## One-time setup (already done for the preview)
1. Cloudflare account, `wrangler login`.
2. Create the database: `npx wrangler d1 create nayab-seeds-db`, then put its id in `wrangler.jsonc` (`database_id`).
3. Apply migrations: `npx wrangler d1 migrations apply nayab-seeds-db --remote`.
4. Secrets (typed into the terminal prompt, never into chat or Git):
   ```
   npx wrangler secret put TURNSTILE_SECRET
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN   # https://<team>.cloudflareaccess.com
   npx wrangler secret put CF_ACCESS_AUD           # the Access application's AUD tag
   npx wrangler secret put ADMIN_EMAILS            # comma-separated owner emails
   ```
5. Turnstile: create a widget in Cloudflare; the public **site key** goes in `/admin/settings`, the secret above.
6. Access: create a self-hosted application covering the admin (Zero Trust, free plan) with an allow policy for the owner emails.

## Every release
```
git pull
npm test              # optional, local
npm run deploy
```
If a release contains a new file in `migrations/`, apply it first: `npx wrangler d1 migrations apply nayab-seeds-db --remote`. Phases 1 to 7 are all applied; Phase 7 had none.

## Optional variables
- `NEXT_PUBLIC_SITE_URL`: only if the public address is not `https://www.nayabseeds.com`.
- `NEXT_PUBLIC_WHATSAPP_NUMBER`: fallback; the number in `/admin/settings` wins.

## Rollback
Cloudflare keeps previous Worker versions: Workers & Pages, nayab-seeds, Deployments, roll back. Database migrations are not rolled back automatically; add a new migration to undo one.
