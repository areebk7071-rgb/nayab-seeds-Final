import { getPlatformProxy } from "wrangler";
import { generateKeyPair, SignJWT, createLocalJWKSet, exportJWK } from "jose";
import { createOrder, trackOrder } from "../lib/server/orders";
import { setOrderStatus, adjustStock } from "../lib/server/admin";
import { requireAdmin } from "../lib/server/access";
import { verifyTurnstile } from "../lib/server/turnstile";

const results: { name: string; pass: boolean; note?: string }[] = [];
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); results.push({ name, pass: true }); }
  catch (e) { results.push({ name, pass: false, note: String((e as Error).message) }); }
}
function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
}

const { env, dispose } = await getPlatformProxy<{ DB: any }>({ configPath: "wrangler.jsonc" });
const db = env.DB;
const admin = { email: "owner@example.test" };
let n = 0;
const key = () => `test-key-${Date.now()}-${++n}-abcdefgh`;
const cust = { name: "Test Buyer", phone: "0300 1234567", address: "House 1, Test Street", city: "Karachi" };
const order = (items: any, over: any = {}) => ({
  submissionKey: key(), items, paymentMethod: "cod", shippingZoneId: "z1", customer: cust, ...over,
});
const row = (sql: string, ...b: unknown[]) => db.prepare(sql).bind(...b).first();
const stock = async (id: string) => row("SELECT stock_on_hand h, stock_reserved r, price_pkr p FROM products WHERE id=?1", id) as any;
const reset = async () => {
  for (const tb of ["order_status_history","stock_adjustments","admin_audit_log","order_items","orders","products","shipping_zones","rate_limits"])
    await db.prepare(`DELETE FROM ${tb}`).run();
  await db.prepare("INSERT INTO shipping_zones (id,name,fee_pkr) VALUES ('z1','TEST ZONE',200)").run();
  await db.prepare("INSERT INTO products (id,name,price_pkr,stock_on_hand) VALUES ('A','Test Seed A',500,10),('B','Test Seed B',300,1),('X','Inactive',100,5)").run();
  await db.prepare("UPDATE products SET is_active=0 WHERE id='X'").run();
};

await reset();

await t("price tampering: client-sent price is ignored, DB price used", async () => {
  const r: any = await createOrder(db, order([{ productId: "A", quantity: 2, price: 1, unitPrice: 1 }], { total: 1, shipping: 0 }));
  eq(r.ok, true);
  const o: any = await row("SELECT subtotal_pkr s, shipping_pkr sh, total_pkr t FROM orders WHERE order_number=?1", r.orderNumber);
  eq([o.s, o.sh, o.t], [1000, 200, 1200]);
});
await t("DB trigger rejects a wrong price snapshot even if app code were bypassed", async () => {
  await db.prepare("INSERT INTO orders (id,order_number,submission_key,payment_method,customer_name,phone,address,city,shipping_zone_id,subtotal_pkr,shipping_pkr,total_pkr) VALUES ('o-x','NS-XXXXXXXX','k-x-1234567890abcd','cod','t','03001234567','a','c','z1',1,0,1)").run();
  let err = "";
  try { await db.prepare("INSERT INTO order_items (id,order_id,product_id,product_name,unit_price_pkr,quantity) VALUES ('i-x','o-x','A','A',1,1)").run(); } catch (e) { err = String(e); }
  eq(err.includes("price_changed"), true, err);
  await db.prepare("DELETE FROM order_status_history WHERE order_id='o-x'").run();
  await db.prepare("DELETE FROM orders WHERE id='o-x'").run();
});
await reset();
await t("oversell: ordering more than available is refused", async () => {
  const r: any = await createOrder(db, order([{ productId: "B", quantity: 2 }]));
  eq([r.ok, r.error], [false, "insufficient_stock"]);
});
await t("concurrent orders for the last unit: exactly one wins", async () => {
  const rs: any[] = await Promise.all(Array.from({ length: 6 }, () => createOrder(db, order([{ productId: "B", quantity: 1 }]))));
  eq(rs.filter((r) => r.ok).length, 1);
  const s = await stock("B");
  eq([s.h, s.r], [1, 1]);
  eq((await row("SELECT COUNT(*) c FROM orders o JOIN order_items i ON i.order_id=o.id WHERE i.product_id='B'") as any).c, 1);
});
await reset();
await t("DB itself blocks oversell when app pre-check is bypassed; whole batch rolls back", async () => {
  let err = "";
  try {
    await db.batch([
      db.prepare("INSERT INTO orders (id,order_number,submission_key,payment_method,customer_name,phone,address,city,shipping_zone_id,subtotal_pkr,shipping_pkr,total_pkr) VALUES ('o-y','NS-YYYYYYYY','k-y-1234567890abcd','cod','t','03001234567','a','c','z1',0,0,0)"),
      db.prepare("INSERT INTO order_items (id,order_id,product_id,product_name,unit_price_pkr,quantity) VALUES ('i1','o-y','A','A',500,3)"),
      db.prepare("INSERT INTO order_items (id,order_id,product_id,product_name,unit_price_pkr,quantity) VALUES ('i2','o-y','B','B',300,2)"),
    ]);
  } catch (e) { err = String(e); }
  eq(err.length > 0, true, "expected failure");
  eq((await row("SELECT COUNT(*) c FROM orders WHERE id='o-y'") as any).c, 0);
  eq((await stock("A")).r, 0, "A reservation rolled back");
});
await t("duplicate submission (same key) creates one order and one reservation", async () => {
  const body = order([{ productId: "A", quantity: 2 }]);
  const a: any = await createOrder(db, body);
  const b: any = await createOrder(db, body);
  const [c, d]: any[] = await Promise.all([createOrder(db, order([{ productId: "A", quantity: 1 }], { submissionKey: "same-key-1234567890abc" })),
                                           createOrder(db, order([{ productId: "A", quantity: 1 }], { submissionKey: "same-key-1234567890abc" }))]);
  eq([a.ok, b.ok, b.duplicate, a.orderNumber === b.orderNumber], [true, true, true, true]);
  eq(c.orderNumber, d.orderNumber);
  eq((await stock("A")).r, 3, "2 + 1 reserved, not doubled");
});
await reset();
await t("inactive or unknown product refused", async () => {
  eq(((await createOrder(db, order([{ productId: "X", quantity: 1 }]))) as any).error, "product_unavailable");
  eq(((await createOrder(db, order([{ productId: "nope", quantity: 1 }]))) as any).error, "product_unavailable");
});
await t("bad input refused (phone, qty 0, negative, 51, fractional, zone, payment, empty cart)", async () => {
  const bad: [any, string][] = [
    [order([{ productId: "A", quantity: 1 }], { customer: { ...cust, phone: "12345" } }), "invalid_phone"],
    [order([{ productId: "A", quantity: 0 }]), "invalid_quantity"],
    [order([{ productId: "A", quantity: -3 }]), "invalid_quantity"],
    [order([{ productId: "A", quantity: 51 }]), "invalid_quantity"],
    [order([{ productId: "A", quantity: 1.5 }]), "invalid_quantity"],
    [order([{ productId: "A", quantity: 1 }], { shippingZoneId: "nope" }), "invalid_shipping_zone"],
    [order([{ productId: "A", quantity: 1 }], { paymentMethod: "card" }), "invalid_payment_method"],
    [order([]), "invalid_items"],
    [order([{ productId: "A", quantity: 1 }], { submissionKey: "short" }), "invalid_submission_key"],
  ];
  for (const [b, e] of bad) eq(((await createOrder(db, b)) as any).error, e);
});
await reset();
await t("confirm moves stock; reject releases; cancel-after-confirm restores", async () => {
  const mk = async (q: number) => ((await createOrder(db, order([{ productId: "A", quantity: q }]))) as any).orderNumber;
  const id = async (num: string) => ((await row("SELECT id FROM orders WHERE order_number=?1", num)) as any).id;
  const o1 = await id(await mk(3)); // reserve 3
  eq((await stock("A")).r, 3);
  eq(await setOrderStatus(db, admin, o1, "confirmed"), { ok: true });
  let s = await stock("A"); eq([s.h, s.r], [7, 0], "confirm");
  eq(await setOrderStatus(db, admin, o1, "cancelled", "customer asked"), { ok: true });
  s = await stock("A"); eq([s.h, s.r], [10, 0], "cancel after confirm");
  const o2 = await id(await mk(4));
  eq(await setOrderStatus(db, admin, o2, "cancelled"), { ok: true });
  s = await stock("A"); eq([s.h, s.r], [10, 0], "reject");
  eq((await row("SELECT COUNT(*) c FROM admin_audit_log") as any).c, 3);
  eq((await row("SELECT COUNT(*) c FROM order_status_history WHERE order_id=?1", o1) as any).c, 3);
});
await t("illegal transitions and stale/repeat actions are refused", async () => {
  const num = ((await createOrder(db, order([{ productId: "A", quantity: 1 }]))) as any).orderNumber;
  const id = ((await row("SELECT id FROM orders WHERE order_number=?1", num)) as any).id;
  eq(((await setOrderStatus(db, admin, id, "delivered")) as any).error, "illegal_transition");
  eq(((await setOrderStatus(db, admin, id, "shipped")) as any).error, "illegal_transition");
  eq(await setOrderStatus(db, admin, id, "confirmed"), { ok: true });
  eq(((await setOrderStatus(db, admin, id, "confirmed")) as any).error, "already_in_status", "double confirm");
  eq((await row("SELECT COUNT(*) c FROM admin_audit_log WHERE target=?1", id) as any).c, 1, "one audit line only");
  eq((await stock("A")).h, 9, "deducted once only");
  eq(((await setOrderStatus(db, admin, "missing", "confirmed")) as any).error, "not_found");
});
await t("stock adjustment: add ok, below-reserved refused, reason required, audited", async () => {
  await createOrder(db, order([{ productId: "A", quantity: 5 }])); // reserved 5, on hand 9
  eq(await adjustStock(db, admin, "A", 10, "new batch"), { ok: true });
  eq(((await adjustStock(db, admin, "A", -100, "typo")) as any).error, "below_reserved_or_zero");
  eq(((await adjustStock(db, admin, "A", 5, "")) as any).error, "reason_required");
  eq(((await adjustStock(db, admin, "missing", 5, "x")) as any).error, "not_found");
  eq((await stock("A")).h, 19);
});

// ---- tracking
await reset();
const placed: any = await createOrder(db, order([{ productId: "A", quantity: 1 }], { customer: { ...cust, notes: "SECRET NOTE", email: "b@example.test" } }));
await t("tracking: right order number + phone returns limited fields only", async () => {
  const r: any = await trackOrder(db, placed.orderNumber, "03001234567", "ip1");
  eq(r.ok, true);
  const text = JSON.stringify(r);
  for (const leak of ["Test Street", "SECRET NOTE", "b@example.test", "0300123", "Test Buyer"]) eq(text.includes(leak), false, `leaked ${leak}`);
  eq(r.order.total, 700);
});
await t("tracking: wrong phone and unknown number look identical", async () => {
  const a: any = await trackOrder(db, placed.orderNumber, "03009999999", "ip2");
  const b: any = await trackOrder(db, "NS-ZZZZZZZZ", "03001234567", "ip2");
  eq([a, b], [{ ok: false, error: "not_found" }, { ok: false, error: "not_found" }]);
});
await t("tracking: guessing is rate limited", async () => {
  let limited = false;
  for (let i = 0; i < 14; i++) { const r: any = await trackOrder(db, "NS-AAAAAAAA", "03001234567", "ip3"); if (r.error === "rate_limited") limited = true; }
  eq(limited, true);
});
await t("tracking: malformed input refused", async () => {
  eq(((await trackOrder(db, "' OR 1=1 --", "03001234567", "ip4")) as any).error, "invalid");
});
await t("SQL injection attempt in customer fields is stored as plain text", async () => {
  const r: any = await createOrder(db, order([{ productId: "A", quantity: 1 }], { customer: { ...cust, name: "Robert'); DROP TABLE orders;--" } }));
  eq(r.ok, true);
  eq((await row("SELECT COUNT(*) c FROM orders") as any).c > 0, true);
});

// ---- admin access
const team = "https://test.cloudflareaccess.com";
const aud = "aud-123";
const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
const jwk = { ...(await exportJWK(publicKey)), alg: "RS256", kid: "k1" };
const keys = createLocalJWKSet({ keys: [jwk] });
const other = await generateKeyPair("RS256");
const cfg = { CF_ACCESS_TEAM_DOMAIN: team, CF_ACCESS_AUD: aud, ADMIN_EMAILS: "Owner@example.test" };
const tok = (o: { iss?: string; aud?: string; exp?: string | number; email?: string; key?: CryptoKey } = {}) =>
  new SignJWT({ email: o.email ?? "owner@example.test" })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(o.iss ?? team).setAudience(o.aud ?? aud).setIssuedAt()
    .setExpirationTime(o.exp ?? "5m").sign(o.key ?? privateKey);
const req = (t?: string) => new Request("https://x.test/api/admin/orders", { headers: t ? { "cf-access-jwt-assertion": t } : {} });
await t("admin: valid token + allowlisted email accepted", async () => eq((await requireAdmin(req(await tok()), cfg, keys))?.email, "owner@example.test"));
await t("admin: no token rejected", async () => eq(await requireAdmin(req(), cfg, keys), null));
await t("admin: wrong audience rejected", async () => eq(await requireAdmin(req(await tok({ aud: "other" })), cfg, keys), null));
await t("admin: wrong issuer rejected", async () => eq(await requireAdmin(req(await tok({ iss: "https://evil.cloudflareaccess.com" })), cfg, keys), null));
await t("admin: expired token rejected", async () => eq(await requireAdmin(req(await tok({ exp: Math.floor(Date.now() / 1000) - 600 })), cfg, keys), null));
await t("admin: token signed with another key rejected", async () => eq(await requireAdmin(req(await tok({ key: other.privateKey })), cfg, keys), null));
await t("admin: valid token but email not on allowlist rejected", async () => eq(await requireAdmin(req(await tok({ email: "stranger@gmail.com" })), cfg, keys), null));
await t("admin: unsigned (alg none) token rejected", async () => {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const fake = `${b({ alg: "none" })}.${b({ iss: team, aud, email: "owner@example.test", exp: 9999999999 })}.`;
  eq(await requireAdmin(req(fake), cfg, keys), null);
});
await t("admin: missing configuration means closed, not open", async () => {
  eq(await requireAdmin(req(await tok()), { CF_ACCESS_TEAM_DOMAIN: team, CF_ACCESS_AUD: aud }, keys), null);
  eq(await requireAdmin(req(await tok()), {}, keys), null);
});

// ---- turnstile
const fakeFetch = (success: boolean) => (async () => new Response(JSON.stringify({ success }))) as unknown as typeof fetch;
await t("turnstile: success accepted, failure refused, missing token refused", async () => {
  eq(await verifyTurnstile("tok", "secret", "1.1.1.1", false, fakeFetch(true)), true);
  eq(await verifyTurnstile("tok", "secret", "1.1.1.1", false, fakeFetch(false)), false);
  eq(await verifyTurnstile(undefined, "secret", "1.1.1.1", false, fakeFetch(true)), false);
});
await t("turnstile: no secret fails closed unless dev bypass", async () => {
  eq(await verifyTurnstile("tok", undefined, "ip", false), false);
  eq(await verifyTurnstile("tok", undefined, "ip", true), true);
});

await dispose();
const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
