# Database (Cloudflare D1)

Database name `nayab-seeds-db`. Schema is in `migrations/`, applied in order. Never edit an applied migration; add a new file.

| Migration | Adds |
|---|---|
| `0001_init.sql` | categories, products, shipping_zones, orders, order_items, order_status_history, stock_adjustments, admin_audit_log, rate_limits, site_settings, and the stock/price/status triggers |
| `0002_catalog.sql` | low-stock threshold, free-shipping-over amount and delivery estimate per zone, category index |
| `0003_reviews_coupons.sql` | reviews, coupons, `orders.coupon_code`, and the coupon triggers |

## Rules the database enforces

- **Price snapshot:** an order line must carry the product's current price, or the insert is refused.
- **Stock:** placing an order reserves units; the database refuses to reserve more than are available (no overselling, whole order rolls back).
- **Status changes:** only allowed moves (pending_confirmation, confirmed, processing, shipped, delivered, cancelled, returned). Illegal jumps are refused.
- **Confirm** deducts stock and releases the reservation. **Cancel** releases the reservation, or returns the stock if the order was already confirmed.
- **History:** every status change and stock change is written automatically (`order_status_history`, `stock_adjustments`).
- **Coupons:** the discount must be exactly what the coupon's rules give; a discount without a valid coupon is refused; usage limit is enforced; cancelling an order gives the use back.

## Status values

- Order: pending_confirmation, confirmed, processing, shipped, delivered, cancelled, returned
- Payment: unpaid, awaiting_verification, paid, refunded
- Review: pending, approved, rejected

## Working with the database

```
# apply new migrations to the real database
npx wrangler d1 migrations apply nayab-seeds-db --remote

# look at data
npx wrangler d1 execute nayab-seeds-db --remote --command "SELECT order_number, status FROM orders ORDER BY created_at DESC LIMIT 10"
```

## Backups

D1 has point-in-time recovery (Time Travel); check Cloudflare's current limits for how far back it goes on your plan. To take your own copy:

```
npx wrangler d1 export nayab-seeds-db --remote --output backup.sql
```

Keep exports private: they contain customer names, phones and addresses.

## Deleting data

Do not delete orders, accounts or tables on the live database without a written reason and a fresh export. The one exception is the planned pre-launch cleanup of test data (`seed/remove-test-data.sql`, see GO_LIVE_CHECKLIST).
