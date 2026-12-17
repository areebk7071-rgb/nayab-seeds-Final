# Operations (running the shop)

Admin: `https://<your-domain>/admin`. You sign in through Cloudflare Access with an allowed email.

## Orders
1. A new order appears as **pending_confirmation**. Stock is reserved, not yet deducted.
2. Contact the customer (WhatsApp or phone) if needed, then **Confirm**. Stock is deducted automatically.
3. Move it along: processing, shipped, delivered. Mark payment **paid** when money arrives (for bank transfer, after checking the transfer).
4. **Cancel** releases the reservation (or returns stock if already confirmed). **Returned** is for goods coming back.
5. Customers look up their order at `/track` with the order number and phone.

## Products and stock
- Add or edit products in **Products**. Use **stock adjustment** for deliveries or corrections; it is logged.
- Shoppers see on-hand minus reserved. Low-stock threshold is per product.

## Shipping zones
- Set the fee, optional free-shipping amount and delivery estimate per zone. **Orders cannot be placed until a zone exists.** Rates are yours to decide; the system never invents them.

## Coupons
- Create percent or fixed coupons with optional minimum, usage limit and expiry. Deactivate instead of deleting.

## Reviews
- New reviews wait in **Reviews**. Only approved reviews are shown and counted. Reject spam.

## Settings (no redeploy needed)
WhatsApp number, bank details, business email and address, return policy, Turnstile site key. Values that look like `[X]` are treated as not filled in and shown as placeholders.

## When something looks wrong
- Order form says "try again later": a rate limit or Turnstile check refused it; wait and retry.
- Admin shows 401: your email is not in `ADMIN_EMAILS`, or the Access session expired; sign in again.
- Check Worker logs in Cloudflare, Workers & Pages, nayab-seeds, Logs.
