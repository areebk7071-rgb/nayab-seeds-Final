# Go-live checklist

Tick each line only after you have seen it work. Nothing here is done by default.

## Business details (owner decides; never invented)
- [ ] Real shipping zones, fees and delivery times entered
- [ ] Bank name, account title, account number entered (or bank transfer left off)
- [ ] Confirmed WhatsApp number in settings
- [ ] Business email and address entered
- [ ] Return policy text entered
- [ ] Privacy retention wording (`[PRIVACY_RETENTION]`) filled in; policy pages reviewed by someone qualified
- [ ] Real products, prices, stock and image links entered

## Technical
- [ ] Namecheap DNS screenshot saved before any change (for rollback)
- [ ] Domain nameservers moved to Cloudflare
- [ ] Custom domain attached to the Worker
- [ ] Access limited to `/admin` and `/api/admin` on the custom domain, admin login tested
- [ ] A second, non-admin email is refused (401)
- [ ] Real Turnstile works on checkout, tracking and reviews
- [ ] `seed/remove-test-data.sql` run once (deletes all test orders, reviews, coupons, products, zones; keeps settings), after exporting a backup
- [ ] One real test order placed by you, confirmed, then cancelled
- [ ] `/robots.txt` on the real domain allows the shop and lists the sitemap; `/sitemap.xml` lists products
- [ ] Cloudflare Web Analytics switched on (free, no cookies)
- [ ] Search Console: add the site and submit the sitemap
- [ ] Old Vercel and Supabase site kept about 2 weeks as a fallback, then retired

## Rollback plan
Point DNS back to Vercel (the saved Namecheap values) or roll back the Worker version. The old site and database are untouched until you retire them.
