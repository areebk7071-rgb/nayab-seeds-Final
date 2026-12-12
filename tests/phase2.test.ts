import { getPlatformProxy } from "wrangler";
import { createOrder } from "../lib/server/orders";
import { setOrderStatus } from "../lib/server/admin";
import { listCatalog, getCatalogProduct, listCatalogCategories, listCatalogZones } from "../lib/server/catalog";
import { createProduct, updateProduct, createCategory, updateCategory, createZone, updateZone, listProductsAdmin } from "../lib/server/catalogAdmin";
import { buildImportSql } from "../scripts/export-supabase-products.mjs";

const results: { name: string; pass: boolean; note?: string }[] = [];
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); results.push({ name, pass: true }); }
  catch (e) { results.push({ name, pass: false, note: String((e as Error).message) }); }
}
function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
}

const { dispose, env } = await getPlatformProxy<{ DB: any }>({ configPath: "wrangler.jsonc" });
const db = env.DB;
const admin = { email: "owner@example.test" };
const row = (sql: string, ...b: unknown[]) => db.prepare(sql).bind(...b).first() as Promise<any>;
let n = 0;
const key = () => `p2-key-${Date.now()}-${++n}-abcdefgh`;
const cust = { name: "Test Buyer", phone: "03001234567", address: "House 1, Test Street", city: "Karachi" };
const order = (items: any, zone = "z1") => ({ submissionKey: key(), items, paymentMethod: "cod", shippingZoneId: zone, customer: cust });

const reset = async () => {
  for (const tb of ["order_status_history","stock_adjustments","admin_audit_log","order_items","orders","products","categories","shipping_zones","rate_limits"])
    await db.prepare(`DELETE FROM ${tb}`).run();
};
await reset();

// ---- catalog (public)
await db.prepare("INSERT INTO categories (id,name) VALUES ('c1','Vegetables'),('c2','Herbs')").run();
await db.prepare("INSERT INTO products (id,name,description,category_id,price_pkr,stock_on_hand,stock_reserved,is_active) VALUES ('a','Tomato','Red 100% juicy',?1,150,10,4,1),('b','Basil','Sweet_basil','c2',120,0,0,1),('h','Hidden','x','c1',99,5,0,0)").bind("c1").run();
await t("catalog: only active products; available = on hand minus reserved; sold out flagged", async () => {
  const p = await listCatalog(db);
  eq(p.map((x) => x.id).sort(), ["a", "b"]);
  const a = p.find((x) => x.id === "a")!; const b = p.find((x) => x.id === "b")!;
  eq([a.available, a.inStock, b.available, b.inStock], [6, true, 0, false]);
  eq(await getCatalogProduct(db, "h"), null);
});
await t("catalog: category filter and search; % and _ are plain text, not wildcards", async () => {
  eq((await listCatalog(db, { category: "Herbs" })).map((x) => x.id), ["b"]);
  eq((await listCatalog(db, { q: "tom" })).map((x) => x.id), ["a"]);
  eq((await listCatalog(db, { q: "%" })).map((x) => x.id), ["a"]);   // only the description containing "%"
  eq((await listCatalog(db, { q: "_" })).map((x) => x.id), ["b"]);   // only "Sweet_basil"
  eq((await listCatalog(db, { q: "'; DROP TABLE products;--" })).length, 0);
});
await t("catalog: categories list counts active products only; public output has no raw stock fields", async () => {
  eq(await listCatalogCategories(db), [{ name: "Herbs", count: 1 }, { name: "Vegetables", count: 1 }]);
  const text = JSON.stringify(await listCatalog(db));
  for (const leak of ["stock_on_hand", "stock_reserved", "low_stock"]) eq(text.includes(leak), false, leak);
});

// ---- admin: products
await reset();
await db.prepare("INSERT INTO categories (id,name) VALUES ('c1','Vegetables')").run();
await t("createProduct: valid product saved with initial stock, history and audit", async () => {
  const r: any = await createProduct(db, admin, { name: "Okra Seeds", description: "Line1\nLine2", categoryId: "c1", price: 250, imageUrl: "https://example.test/okra.jpg", stock: 12 });
  eq(r.ok, true);
  const p = await row("SELECT * FROM products WHERE id=?1", r.id);
  eq([p.name, p.description, p.price_pkr, p.stock_on_hand, p.stock_reserved, p.is_active], ["Okra Seeds", "Line1\nLine2", 250, 12, 0, 1]);
  eq((await row("SELECT delta, reason FROM stock_adjustments WHERE product_id=?1", r.id)), { delta: 12, reason: "initial_stock" });
  eq((await row("SELECT COUNT(*) c FROM admin_audit_log WHERE action='product_create'")).c, 1);
});
await t("createProduct: bad input refused (price, name, image link, stock, category)", async () => {
  const base = { name: "X", price: 100 };
  const cases: [any, string][] = [
    [{ ...base, price: -1 }, "invalid_price"], [{ ...base, price: 10.5 }, "invalid_price"], [{ ...base, price: 99999999 }, "invalid_price"],
    [{ ...base, price: "100" }, "invalid_price"], [{ ...base, name: "  " }, "invalid_name"],
    [{ ...base, imageUrl: "javascript:alert(1)" }, "invalid_image_url"], [{ ...base, imageUrl: "http://example.test/a.jpg" }, "invalid_image_url"],
    [{ ...base, imageUrl: "data:image/png;base64,AAAA" }, "invalid_image_url"], [{ ...base, stock: -5 }, "invalid_stock"],
    [{ ...base, categoryId: "no-such-category" }, "invalid_reference"],
  ];
  for (const [c, e] of cases) eq(((await createProduct(db, admin, c)) as any).error, e, JSON.stringify(c));
  eq((await row("SELECT COUNT(*) c FROM products WHERE name='X'")).c, 0);
});
await db.prepare("INSERT INTO shipping_zones (id,name,fee_pkr,free_shipping_over_pkr) VALUES ('z1','TEST ZONE',200,1000),('z2','TEST ZONE 2',200,NULL)").run();
await db.prepare("INSERT INTO products (id,name,price_pkr,stock_on_hand) VALUES ('P',  'Priced',500,50)").run();
await t("updateProduct: new price applies to new orders; old order keeps its snapshot", async () => {
  const o1: any = await createOrder(db, order([{ productId: "P", quantity: 1 }]));
  eq(((await updateProduct(db, admin, "P", { price: 700 })) as any).ok, true);
  const o2: any = await createOrder(db, order([{ productId: "P", quantity: 1 }]));
  eq((await row("SELECT subtotal_pkr s FROM orders WHERE order_number=?1", o1.orderNumber)).s, 500);
  eq((await row("SELECT subtotal_pkr s FROM orders WHERE order_number=?1", o2.orderNumber)).s, 700);
  eq((await row("SELECT detail d FROM admin_audit_log WHERE action='product_update'")).d.includes("price 500 -> 700"), true);
});
await t("updateProduct: deactivating blocks new orders; edits validated; missing product -> not_found", async () => {
  eq(((await updateProduct(db, admin, "P", { isActive: false })) as any).ok, true);
  eq(((await createOrder(db, order([{ productId: "P", quantity: 1 }]))) as any).error, "product_unavailable");
  eq(((await updateProduct(db, admin, "P", { price: -5 })) as any).error, "invalid_price");
  eq(((await updateProduct(db, admin, "P", { isActive: "yes" })) as any).error, "invalid_active");
  eq(((await updateProduct(db, admin, "P", {})) as any).error, "nothing_to_update");
  eq(((await updateProduct(db, admin, "nope", { price: 5 })) as any).error, "not_found");
  eq(((await updateProduct(db, admin, "P", { categoryId: "zzz" })) as any).error, "invalid_reference");
});
await t("updateProduct cannot touch stock (stock only changes through adjustStock/orders)", async () => {
  await updateProduct(db, admin, "P", { name: "Priced 2", stock_on_hand: 99999, stockOnHand: 99999 } as any);
  eq((await row("SELECT stock_on_hand h FROM products WHERE id='P'")).h, 50);
});
await t("admin product list flags low stock", async () => {
  await db.prepare("INSERT INTO products (id,name,price_pkr,stock_on_hand,low_stock_threshold) VALUES ('L','Low one',10,3,5)").run();
  const l: any[] = (await listProductsAdmin(db)) as any;
  eq(l.find((x) => x.id === "L").low_stock, 1);
});

// ---- categories and zones
await t("categories: create, rename, duplicate names refused", async () => {
  const a: any = await createCategory(db, admin, "Flowers");
  eq(a.ok, true);
  eq(((await createCategory(db, admin, "Flowers")) as any).error, "duplicate_name");
  eq(((await createCategory(db, admin, "")) as any).error, "invalid_name");
  eq(((await updateCategory(db, admin, a.id, { name: "Flowers & Herbs" })) as any).ok, true);
  eq(((await updateCategory(db, admin, "nope", { name: "Z" })) as any).error, "not_found");
});
await t("zones: create/update validated; public list shows only active zones", async () => {
  const z: any = await createZone(db, admin, { name: "Zone Q", fee: 300, freeOver: 2000, estimate: "[CONFIGURE_BY_ZONE]" });
  eq(z.ok, true);
  for (const [b, e] of [[{ name: "Bad", fee: -1 }, "invalid_fee"], [{ name: "Bad", fee: 1.5 }, "invalid_fee"], [{ name: "", fee: 1 }, "invalid_name"], [{ name: "Bad", fee: 1, freeOver: 0 }, "invalid_free_over"]] as [any, string][])
    eq(((await createZone(db, admin, b)) as any).error, e);
  eq(((await updateZone(db, admin, z.id, { isActive: false })) as any).ok, true);
  eq((await listCatalogZones(db)).some((x) => x.id === z.id), false);
  eq(((await updateZone(db, admin, z.id, { freeOver: null, fee: 350, isActive: true })) as any).ok, true);
  eq((await listCatalogZones(db)).find((x) => x.id === z.id)?.fee, 350);
  eq(((await updateZone(db, admin, "nope", { fee: 1 })) as any).error, "not_found");
});

// ---- free-shipping threshold in orders
await reset();
await db.prepare("INSERT INTO shipping_zones (id,name,fee_pkr,free_shipping_over_pkr) VALUES ('z1','TEST ZONE',200,1000),('z2','TEST ZONE 2',200,NULL)").run();
await db.prepare("INSERT INTO products (id,name,price_pkr,stock_on_hand) VALUES ('P','Priced',500,50)").run();
await t("shipping: free at/above the zone threshold, charged below it, never free when no threshold", async () => {
  const get = async (r: any) => row("SELECT shipping_pkr s, total_pkr t FROM orders WHERE order_number=?1", r.orderNumber);
  eq(await get(await createOrder(db, order([{ productId: "P", quantity: 1 }]))), { s: 200, t: 700 });
  eq(await get(await createOrder(db, order([{ productId: "P", quantity: 2 }]))), { s: 0, t: 1000 });
  eq(await get(await createOrder(db, order([{ productId: "P", quantity: 3 }]))), { s: 0, t: 1500 });
  eq(await get(await createOrder(db, order([{ productId: "P", quantity: 3 }], "z2"))), { s: 200, t: 1700 });
});

// ---- import script
await reset();
const tricky = [
  { id: "id-1", name: "O'Brien's Tomato", description: "Line one\nLine two; with 'quotes'", price: 150, stock: 7, category: "Veg'ies", image_url: "https://example.test/t.jpg", is_active: true },
  { id: "id-2", name: "'; DROP TABLE products;--", description: null, price: 99.6, stock: "3", category: "Veg'ies", image_url: "http://insecure.test/x.jpg", is_active: false },
  { id: "id-3", name: "Emoji 🌱 seed", description: "ok", price: 80, stock: -4, category: null, image_url: null, is_active: true },
  { id: "", name: "No id", price: 5 }, { id: "id-5", name: "Bad price", price: "abc" },
];
const built = buildImportSql(tricky);
await t("import: tricky names/descriptions load exactly; bad rows skipped with warnings; nothing is dropped", async () => {
  eq([built.products, built.categories], [3, 1]);
  eq(built.warnings.length >= 3, true);
  await db.exec(built.sql);
  eq((await row("SELECT COUNT(*) c FROM products")).c, 3);
  const a = await row("SELECT * FROM products WHERE id='id-1'");
  eq([a.name, a.description, a.price_pkr, a.stock_on_hand], ["O'Brien's Tomato", "Line one\nLine two; with 'quotes'", 150, 7]);
  const b = await row("SELECT * FROM products WHERE id='id-2'");
  eq([b.name, b.price_pkr, b.image_url, b.is_active], ["'; DROP TABLE products;--", 100, null, 0]);
  eq((await row("SELECT stock_on_hand h FROM products WHERE id='id-3'")).h, 0);
  eq((await row("SELECT name FROM categories")).name, "Veg'ies");
  eq((await row("SELECT category_id FROM products WHERE id='id-1'")).category_id === (await row("SELECT id FROM categories")).id, true);
});
await t("import: re-running updates details but never resets stock or reservations", async () => {
  await db.prepare("UPDATE products SET stock_on_hand=40, stock_reserved=5 WHERE id='id-1'").run();
  await db.exec(buildImportSql([{ ...tricky[0], name: "Renamed Tomato", price: 175, stock: 7 }]).sql);
  const a = await row("SELECT name, price_pkr p, stock_on_hand h, stock_reserved r FROM products WHERE id='id-1'");
  eq([a.name, a.p, a.h, a.r], ["Renamed Tomato", 175, 40, 5]);
  eq((await row("SELECT COUNT(*) c FROM categories")).c, 1);
});

await dispose();
const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
