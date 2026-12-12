-- Phase 2: catalog fields. Nothing here invents business data: thresholds and
-- delivery text are blank/defaults until you set them in admin.

ALTER TABLE products ADD COLUMN low_stock_threshold INTEGER NOT NULL DEFAULT 5
  CHECK (low_stock_threshold >= 0);

-- Optional per-zone free-delivery threshold (NULL = never free) and a text
-- estimate such as "3-5 working days" that you configure per zone.
ALTER TABLE shipping_zones ADD COLUMN free_shipping_over_pkr INTEGER
  CHECK (free_shipping_over_pkr IS NULL OR free_shipping_over_pkr > 0);
ALTER TABLE shipping_zones ADD COLUMN delivery_estimate TEXT;

CREATE INDEX idx_products_category ON products(category_id);
