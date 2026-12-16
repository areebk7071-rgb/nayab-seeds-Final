-- Phase 6: moderated reviews and basic coupons.
-- Nothing here deletes or changes existing rows. orders gets one new nullable
-- column. The database itself enforces the coupon rules, so the website can
-- never grant a discount the rules do not allow.

-- ---------------------------------------------------------------- reviews
CREATE TABLE reviews (
  id             TEXT PRIMARY KEY,
  product_id     TEXT NOT NULL REFERENCES products(id),
  rating         INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  author_name    TEXT NOT NULL,
  body           TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  submission_key TEXT NOT NULL UNIQUE,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  moderated_at   TEXT,
  moderated_by   TEXT
);
CREATE INDEX idx_reviews_product ON reviews(product_id, status, created_at);
CREATE INDEX idx_reviews_status ON reviews(status, created_at);

-- ---------------------------------------------------------------- coupons
CREATE TABLE coupons (
  code             TEXT PRIMARY KEY CHECK (code = upper(code) AND length(code) BETWEEN 3 AND 30),
  kind             TEXT NOT NULL CHECK (kind IN ('percent','fixed')),
  value            INTEGER NOT NULL CHECK (value > 0),
  min_subtotal_pkr INTEGER NOT NULL DEFAULT 0 CHECK (min_subtotal_pkr >= 0),
  max_uses         INTEGER CHECK (max_uses IS NULL OR max_uses > 0),
  used_count       INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  expires_at       TEXT,
  is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (kind <> 'percent' OR value <= 100)
);

ALTER TABLE orders ADD COLUMN coupon_code TEXT REFERENCES coupons(code);

-- An order may carry a discount only through a valid coupon, and the discount
-- must be exactly what the coupon rules give for that subtotal.
CREATE TRIGGER trg_order_coupon_check BEFORE INSERT ON orders
BEGIN
  SELECT RAISE(ABORT, 'coupon_invalid')
    WHERE NEW.coupon_code IS NULL AND NEW.discount_pkr <> 0;
  SELECT RAISE(ABORT, 'coupon_invalid')
    WHERE NEW.coupon_code IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM coupons c
       WHERE c.code = NEW.coupon_code
         AND c.is_active = 1
         AND (c.expires_at IS NULL OR c.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         AND NEW.subtotal_pkr >= c.min_subtotal_pkr
         AND NEW.discount_pkr = (CASE c.kind
               WHEN 'percent' THEN (NEW.subtotal_pkr * c.value) / 100
               ELSE MIN(c.value, NEW.subtotal_pkr) END)
    );
END;

-- A coupon use is counted when the order is placed and given back if the
-- order is cancelled/rejected.
CREATE TRIGGER trg_order_coupon_use AFTER INSERT ON orders
WHEN NEW.coupon_code IS NOT NULL
BEGIN
  UPDATE coupons SET used_count = used_count + 1 WHERE code = NEW.coupon_code;
END;

CREATE TRIGGER trg_coupon_limit BEFORE UPDATE OF used_count ON coupons
WHEN NEW.used_count > OLD.used_count AND NEW.max_uses IS NOT NULL AND NEW.used_count > NEW.max_uses
BEGIN
  SELECT RAISE(ABORT, 'coupon_exhausted');
END;

CREATE TRIGGER trg_order_coupon_release AFTER UPDATE OF status ON orders
WHEN NEW.status = 'cancelled' AND OLD.status <> 'cancelled' AND NEW.coupon_code IS NOT NULL
BEGIN
  UPDATE coupons SET used_count = used_count - 1 WHERE code = NEW.coupon_code AND used_count > 0;
END;
