-- TEST DATA ONLY. Remove with seed/remove-test-data.sql before launch.
INSERT INTO shipping_zones (id, name, fee_pkr) VALUES ('test-zone', 'TEST ZONE (not a real rate)', 100);
INSERT INTO products (id, name, description, price_pkr, stock_on_hand) VALUES
  ('test-tomato', 'TEST Tomato Seeds', 'Test product, not for sale', 150, 20),
  ('test-basil',  'TEST Basil Seeds',  'Test product, not for sale', 120, 5),
  ('test-rare',   'TEST Rare Seed (1 left)', 'Test product, not for sale', 500, 1);
