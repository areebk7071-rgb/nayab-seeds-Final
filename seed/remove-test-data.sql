-- Run ONLY before launch, while the database holds nothing but test data.
-- Deletes every order, product and shipping zone. Real data is never run through this.
DELETE FROM order_status_history;
DELETE FROM stock_adjustments;
DELETE FROM order_items;
DELETE FROM orders;
DELETE FROM admin_audit_log;
DELETE FROM rate_limits;
DELETE FROM products;
DELETE FROM shipping_zones;
