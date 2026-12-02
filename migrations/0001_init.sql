-- Nayab Seeds: Phase 1 schema (Cloudflare D1 / SQLite)
-- Money is stored as whole rupees (INTEGER). Timestamps are ISO-8601 UTC text.
-- Business rules live here as constraints and triggers so no application bug
-- can oversell stock, store a wrong price, or make an illegal status jump.

CREATE TABLE categories (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  description    TEXT,
  category_id    TEXT REFERENCES categories(id),
  price_pkr      INTEGER NOT NULL CHECK (price_pkr >= 0),
  image_url      TEXT,
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  stock_on_hand  INTEGER NOT NULL DEFAULT 0 CHECK (stock_on_hand >= 0),
  stock_reserved INTEGER NOT NULL DEFAULT 0 CHECK (stock_reserved >= 0),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (stock_reserved <= stock_on_hand)
);
CREATE INDEX idx_products_active ON products(is_active, created_at);

CREATE TABLE shipping_zones (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  fee_pkr    INTEGER NOT NULL CHECK (fee_pkr >= 0),
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

CREATE TABLE orders (
  id               TEXT PRIMARY KEY,
  order_number     TEXT NOT NULL UNIQUE,
  submission_key   TEXT NOT NULL UNIQUE,
  status           TEXT NOT NULL DEFAULT 'pending_confirmation'
    CHECK (status IN ('pending_confirmation','confirmed','processing','shipped','delivered','cancelled','returned')),
  payment_method   TEXT NOT NULL CHECK (payment_method IN ('cod','bank_transfer')),
  payment_status   TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid','awaiting_verification','paid','refunded')),
  customer_name    TEXT NOT NULL,
  phone            TEXT NOT NULL,
  email            TEXT,
  address          TEXT NOT NULL,
  city             TEXT NOT NULL,
  province         TEXT,
  notes            TEXT,
  shipping_zone_id TEXT NOT NULL REFERENCES shipping_zones(id),
  subtotal_pkr     INTEGER NOT NULL CHECK (subtotal_pkr >= 0),
  shipping_pkr     INTEGER NOT NULL CHECK (shipping_pkr >= 0),
  discount_pkr     INTEGER NOT NULL DEFAULT 0 CHECK (discount_pkr >= 0),
  total_pkr        INTEGER NOT NULL,
  last_actor       TEXT NOT NULL DEFAULT 'customer',
  last_note        TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  confirmed_at     TEXT,
  CHECK (total_pkr = subtotal_pkr + shipping_pkr - discount_pkr),
  CHECK (total_pkr >= 0)
);
CREATE INDEX idx_orders_status ON orders(status, created_at);
CREATE INDEX idx_orders_phone ON orders(phone);

CREATE TABLE order_items (
  id             TEXT PRIMARY KEY,
  order_id       TEXT NOT NULL REFERENCES orders(id),
  product_id     TEXT NOT NULL REFERENCES products(id),
  product_name   TEXT NOT NULL,
  unit_price_pkr INTEGER NOT NULL CHECK (unit_price_pkr >= 0),
  quantity       INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  UNIQUE (order_id, product_id)
);
CREATE INDEX idx_order_items_order ON order_items(order_id);

CREATE TABLE order_status_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    TEXT NOT NULL REFERENCES orders(id),
  from_status TEXT,
  to_status   TEXT NOT NULL,
  actor       TEXT NOT NULL,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_history_order ON order_status_history(order_id);

CREATE TABLE stock_adjustments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id TEXT NOT NULL REFERENCES products(id),
  delta      INTEGER NOT NULL,
  reason     TEXT NOT NULL,
  order_id   TEXT,
  actor      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_adjust_product ON stock_adjustments(product_id);

CREATE TABLE admin_audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  target     TEXT,
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE rate_limits (
  bucket       TEXT PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

CREATE TABLE site_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ---------------------------------------------------------------- triggers

-- A price snapshot must equal the live price, and only active products sell.
CREATE TRIGGER trg_item_validate BEFORE INSERT ON order_items
BEGIN
  SELECT RAISE(ABORT, 'product_unavailable')
    WHERE NOT EXISTS (SELECT 1 FROM products WHERE id = NEW.product_id AND is_active = 1);
  SELECT RAISE(ABORT, 'price_changed')
    WHERE NEW.unit_price_pkr <> (SELECT price_pkr FROM products WHERE id = NEW.product_id);
END;

-- Placing an order reserves stock. The products CHECK (reserved <= on hand)
-- fails if there is not enough, which rolls back the whole order batch.
CREATE TRIGGER trg_item_reserve AFTER INSERT ON order_items
BEGIN
  UPDATE products SET stock_reserved = stock_reserved + NEW.quantity,
                      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id = NEW.product_id;
END;

CREATE TRIGGER trg_order_created AFTER INSERT ON orders
BEGIN
  INSERT INTO order_status_history (order_id, from_status, to_status, actor)
  VALUES (NEW.id, NULL, NEW.status, 'customer');
END;

-- Only legal status moves are allowed.
CREATE TRIGGER trg_order_transition BEFORE UPDATE OF status ON orders
WHEN OLD.status <> NEW.status
BEGIN
  SELECT RAISE(ABORT, 'illegal_transition')
   WHERE NOT (
        (OLD.status = 'pending_confirmation' AND NEW.status IN ('confirmed','cancelled'))
     OR (OLD.status = 'confirmed'  AND NEW.status IN ('processing','shipped','cancelled'))
     OR (OLD.status = 'processing' AND NEW.status IN ('shipped','cancelled'))
     OR (OLD.status = 'shipped'    AND NEW.status IN ('delivered','returned'))
     OR (OLD.status = 'delivered'  AND NEW.status = 'returned')
   );
END;

CREATE TRIGGER trg_order_history AFTER UPDATE OF status ON orders
WHEN OLD.status <> NEW.status
BEGIN
  INSERT INTO order_status_history (order_id, from_status, to_status, actor, note)
  VALUES (NEW.id, OLD.status, NEW.status, NEW.last_actor, NEW.last_note);
END;

-- Confirmation: units leave stock on hand and the reservation is released.
CREATE TRIGGER trg_order_confirm AFTER UPDATE OF status ON orders
WHEN OLD.status = 'pending_confirmation' AND NEW.status = 'confirmed'
BEGIN
  UPDATE products
     SET stock_on_hand  = stock_on_hand  - (SELECT SUM(quantity) FROM order_items WHERE order_id = NEW.id AND product_id = products.id),
         stock_reserved = stock_reserved - (SELECT SUM(quantity) FROM order_items WHERE order_id = NEW.id AND product_id = products.id),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id IN (SELECT product_id FROM order_items WHERE order_id = NEW.id);
  INSERT INTO stock_adjustments (product_id, delta, reason, order_id, actor)
  SELECT product_id, -quantity, 'order_confirmed', NEW.id, NEW.last_actor
    FROM order_items WHERE order_id = NEW.id;
END;

-- Rejected before confirmation: just release the reservation.
CREATE TRIGGER trg_order_reject AFTER UPDATE OF status ON orders
WHEN OLD.status = 'pending_confirmation' AND NEW.status = 'cancelled'
BEGIN
  UPDATE products
     SET stock_reserved = stock_reserved - (SELECT SUM(quantity) FROM order_items WHERE order_id = NEW.id AND product_id = products.id),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id IN (SELECT product_id FROM order_items WHERE order_id = NEW.id);
END;

-- Cancelled after confirmation: the units go back on the shelf.
CREATE TRIGGER trg_order_cancel_confirmed AFTER UPDATE OF status ON orders
WHEN OLD.status IN ('confirmed','processing') AND NEW.status = 'cancelled'
BEGIN
  UPDATE products
     SET stock_on_hand = stock_on_hand + (SELECT SUM(quantity) FROM order_items WHERE order_id = NEW.id AND product_id = products.id),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id IN (SELECT product_id FROM order_items WHERE order_id = NEW.id);
  INSERT INTO stock_adjustments (product_id, delta, reason, order_id, actor)
  SELECT product_id, quantity, 'order_cancelled_after_confirm', NEW.id, NEW.last_actor
    FROM order_items WHERE order_id = NEW.id;
END;
