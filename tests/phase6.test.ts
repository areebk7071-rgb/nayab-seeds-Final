import { getPlatformProxy } from "wrangler";
import { createOrder } from "../lib/server/orders";
import { setOrderStatus } from "../lib/server/admin";
import { checkCoupon, createCoupon as createCouponTyped, setCouponActive, listCouponsAdmin } from "../lib/server/coupons";
import { submitReview, approvedReviews, moderateReview, listReviewsAdmin, pendingReviewCount } from "../lib/server/reviews";
import { getShopInfo, updateSettings } from "../lib/server/settings";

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
const createCoupon = (d: unknown, a: { email: string }, p: Record<string, unknown>): Promise<any> => createCouponTyped(d as never, a, p);
const row = (sql: string, ...b: unknown[]) => db.prepare(sql).bind(...b).first() as Promise<any>;
let n = 0;
const key = () => `p6-key-${Date.now()}-${++n}-abcdefgh`;
const cust = { name: "TEST Buyer", phone: "0300 1234567", address: "House 1, Test Street", city: "Karachi" };
const order = (code?: unknown, qty = 2, k = key()) =>
  createOrder(db, { submissionKey: k, items: [{ productId: "A", quantity: qty }], paymentMethod: "cod", shippingZoneId: "z1", couponCode: code, customer: cust } as any) as Promise<any>;

for (const tb of ["reviews","order_status_history","stock_adjustments","admin_audit_log","order_items","orders","coupons","products","shipping_zones","rate_limits","site_settings"])
  await db.prepare(`DELETE FROM ${tb}`).run();
await db.prepare("INSERT INTO shipping_zones (id,name,fee_pkr) VALUES ('z1','TEST ZONE',100)").run();
await db.prepare("INSERT INTO products (id,name,price_pkr,stock_on_hand) VALUES ('A','Test Seed A',500,100),('B','Test Seed B',50,5)").run();

// ------------------------------------------------------------------ coupons
await t("creating coupons validates input and is audited", async () => {
  eq((await createCoupon(db, admin, { code: "TEN", kind: "percent", value: 10 })), { ok: true });
  eq((await createCoupon(db, admin, { code: "ten", kind: "percent", value: 10 })), { ok: false, error: "duplicate_name" });
  eq((await createCoupon(db, admin, { code: "X", kind: "percent", value: 10 })).error, "invalid_code");
  eq((await createCoupon(db, admin, { code: "BAD1", kind: "percent", value: 101 })).error, "invalid_value");
  eq((await createCoupon(db, admin, { code: "BAD2", kind: "percent", value: 0 })).error, "invalid_value");
  eq((await createCoupon(db, admin, { code: "BAD3", kind: "free", value: 5 })).error, "invalid_kind");
  eq((await createCoupon(db, admin, { code: "BAD4", kind: "fixed", value: 5, expiresOn: "tomorrow" })).error, "invalid_expiry");
  eq((await createCoupon(db, admin, { code: "BAD5", kind: "fixed", value: 5, maxUses: 0 })).error, "invalid_max_uses");
  eq((await row("SELECT COUNT(*) c FROM admin_audit_log WHERE action='coupon_create'")).c, 1);
  eq((await listCouponsAdmin(db)).length, 1);
});
await t("percent code: discount worked out by the server, total and stored coupon correct", async () => {
  const r = await order("ten"); // subtotal 1000, 10% = 100, shipping 100
  eq([r.ok, r.totalPkr], [true, 1000]);
  const o = await row("SELECT subtotal_pkr s, shipping_pkr sh, discount_pkr d, total_pkr t, coupon_code c FROM orders WHERE order_number=?1", r.orderNumber);
  eq([o.s, o.sh, o.d, o.t, o.c], [1000, 100, 100, 1000, "TEN"]);
  eq((await row("SELECT used_count u FROM coupons WHERE code='TEN'")).u, 1);
});
await t("percent rounds down to whole rupees", async () => {
  await createCoupon(db, admin, { code: "THIRD", kind: "percent", value: 33 });
  const r = await order("THIRD", 1); // 500 * 33% = 165
  eq((await row("SELECT discount_pkr d FROM orders WHERE order_number=?1", r.orderNumber)).d, 165);
  const c: any = await checkCoupon(db, "third", 101);
  eq(c.discount, 33); // floor(33.33)
});
await t("fixed code never discounts more than the items cost", async () => {
  await createCoupon(db, admin, { code: "BIG", kind: "fixed", value: 5000 });
  const r = await order("BIG", 1); // subtotal 500
  const o = await row("SELECT d, t FROM (SELECT discount_pkr d, total_pkr t FROM orders WHERE order_number=?1)", r.orderNumber);
  eq([o.d, o.t], [500, 100]); // only delivery is left to pay
});
await t("unknown, switched-off and malformed codes all get the same refusal; no order is created", async () => {
  await createCoupon(db, admin, { code: "OFFCODE", kind: "fixed", value: 10 });
  eq(await setCouponActive(db, admin, "OFFCODE", false), { ok: true });
  const before = (await row("SELECT COUNT(*) c FROM orders")).c;
  for (const bad of ["NOPE123", "offcode", "!!", "a".repeat(40), 12345, {}]) {
    const r = await order(bad);
    eq([r.ok, r.error], [false, "invalid_coupon"], String(bad));
  }
  eq((await row("SELECT COUNT(*) c FROM orders")).c, before);
  eq((await row("SELECT stock_reserved r FROM products WHERE id='A'")).r, 2 + 1 + 1 /* TEN(2) + THIRD(1) + BIG(1) */ - 0, "no stock reserved by refused orders");
});
await t("empty coupon field is the same as no coupon", async () => {
  for (const v of [undefined, null, "", "   "]) {
    const r = await order(v, 1);
    eq([r.ok, r.totalPkr], [true, 600]);
  }
});
await t("minimum order is enforced", async () => {
  await createCoupon(db, admin, { code: "MIN2000", kind: "fixed", value: 100, minSubtotal: 2000 });
  const low = await order("MIN2000", 1);
  eq([low.ok, low.error, low.detail], [false, "coupon_min_subtotal", "2000"]);
  const ok = await order("MIN2000", 4);
  eq([ok.ok, ok.totalPkr], [true, 2000 + 100 - 100]);
});
await t("expired codes are refused (database also refuses a forged order for them)", async () => {
  await createCoupon(db, admin, { code: "OLD", kind: "fixed", value: 50 });
  await db.prepare("UPDATE coupons SET expires_at='2020-01-01T00:00:00.000Z' WHERE code='OLD'").run();
  eq((await order("OLD")).error, "invalid_coupon");
  await createCoupon(db, admin, { code: "FUTURE", kind: "fixed", value: 50, expiresOn: "2099-12-31" });
  eq((await order("FUTURE", 1)).ok, true);
});
await t("a code with limited uses runs out; the refused order reserves nothing", async () => {
  await createCoupon(db, admin, { code: "ONCE", kind: "fixed", value: 10, maxUses: 1 });
  eq((await order("ONCE", 1)).ok, true);
  const reservedBefore = (await row("SELECT stock_reserved r FROM products WHERE id='A'")).r;
  const orders = (await row("SELECT COUNT(*) c FROM orders")).c;
  eq((await order("ONCE", 1)).error, "invalid_coupon");
  eq((await row("SELECT stock_reserved r FROM products WHERE id='A'")).r, reservedBefore);
  eq((await row("SELECT COUNT(*) c FROM orders")).c, orders);
  eq((await row("SELECT used_count u FROM coupons WHERE code='ONCE'")).u, 1);
});
await t("two buyers racing for the last use: the database lets only one through", async () => {
  await createCoupon(db, admin, { code: "LAST", kind: "fixed", value: 10, maxUses: 1 });
  // Both pass the pre-check (nobody has used it yet) and reach the insert together.
  const [a, b] = await Promise.all([order("LAST", 1), order("LAST", 1)]);
  eq([a.ok, b.ok].filter(Boolean).length, 1);
  eq((await row("SELECT used_count u FROM coupons WHERE code='LAST'")).u, 1);
  eq((await row("SELECT COUNT(*) c FROM orders WHERE coupon_code='LAST'")).c, 1);
});
await t("repeating the same submission does not use the code twice", async () => {
  await createCoupon(db, admin, { code: "DUP", kind: "fixed", value: 10, maxUses: 5 });
  const k = key();
  const a = await order("DUP", 1, k); const b = await order("DUP", 1, k);
  eq([a.ok, b.ok, b.duplicate, b.orderNumber], [true, true, true, a.orderNumber]);
  eq((await row("SELECT used_count u FROM coupons WHERE code='DUP'")).u, 1);
});
await t("rejecting or cancelling an order gives the coupon use back (once)", async () => {
  await createCoupon(db, admin, { code: "BACK", kind: "fixed", value: 10, maxUses: 1 });
  const r = await order("BACK", 1);
  const id = (await row("SELECT id FROM orders WHERE order_number=?1", r.orderNumber)).id;
  eq((await row("SELECT used_count u FROM coupons WHERE code='BACK'")).u, 1);
  eq(await setOrderStatus(db, admin, id, "cancelled"), { ok: true });
  eq((await row("SELECT used_count u FROM coupons WHERE code='BACK'")).u, 0);
  eq((await order("BACK", 1)).ok, true); // usable again
});
await t("the database refuses forged discounts even if the app is bypassed", async () => {
  const base = (disc: number, code: string | null, sub = 1000) =>
    db.prepare(
      `INSERT INTO orders (id, order_number, submission_key, payment_method, customer_name, phone, address, city,
                           shipping_zone_id, subtotal_pkr, shipping_pkr, discount_pkr, total_pkr, coupon_code)
       VALUES (?1,?2,?3,'cod','X','03001234567','a','c','z1',?4,100,?5,?6,?7)`
    ).bind(crypto.randomUUID(), "NS-" + Math.random().toString(36).slice(2, 10).toUpperCase(), key(), sub, disc, sub + 100 - disc, code).run();
  let msg = "";
  try { await base(50, null); } catch (e) { msg = String((e as Error).message); }
  if (!msg.includes("coupon_invalid")) throw new Error("discount without coupon accepted: " + msg);
  msg = "";
  try { await base(900, "TEN"); } catch (e) { msg = String((e as Error).message); }   // TEN is 10% -> only 100 allowed
  if (!msg.includes("coupon_invalid")) throw new Error("oversized discount accepted: " + msg);
  msg = "";
  try { await base(100, "NOSUCH"); } catch (e) { msg = String((e as Error).message); }
  if (!msg.includes("FOREIGN KEY") && !msg.includes("coupon_invalid")) throw new Error("unknown coupon accepted: " + msg);
  await base(100, "TEN"); // the right amount is accepted
});
await t("checkCoupon works for the checkout preview", async () => {
  eq(await checkCoupon(db, "TEN", 1000), { ok: true, code: "TEN", discount: 100 });
  eq((await checkCoupon(db, "nope", 1000)).ok, false);
  eq(await checkCoupon(db, "MIN2000", 10), { ok: false, error: "coupon_min_subtotal", minSubtotal: 2000 });
});

// ------------------------------------------------------------------ reviews
const rv = (over: Record<string, unknown> = {}, ip = "ip1"): Promise<any> =>
  submitReview(db, { productId: "A", rating: 5, name: "Sana", body: "Great germination, very happy.", submissionKey: key(), ...over }, ip);

await t("a new review is stored as waiting and is NOT visible to shoppers", async () => {
  eq(await rv(), { ok: true, duplicate: false });
  eq((await approvedReviews(db, "A")).count, 0);
  eq(await pendingReviewCount(db), 1);
  eq((await listReviewsAdmin(db, "pending")).length, 1);
});
await t("bad reviews are refused: rating, name, empty or tiny text, unknown/hidden product", async () => {
  eq((await rv({ rating: 0 })).error, "invalid_rating");
  eq((await rv({ rating: 6 })).error, "invalid_rating");
  eq((await rv({ rating: 4.5 })).error, "invalid_rating");
  eq((await rv({ name: "  " })).error, "invalid_name");
  eq((await rv({ body: "ok" })).error, "invalid_body");
  eq((await rv({ body: "x".repeat(1001) })).error, "invalid_body");
  eq((await rv({ productId: "NOPE" })).error, "invalid_product");
  await db.prepare("UPDATE products SET is_active=0 WHERE id='B'").run();
  eq((await rv({ productId: "B" })).error, "invalid_product");
  await db.prepare("UPDATE products SET is_active=1 WHERE id='B'").run();
  eq((await rv({ submissionKey: "short" })).error, "invalid_submission_key");
  eq(await pendingReviewCount(db), 1);
});
await t("resubmitting the same review (double click) stores it once", async () => {
  const k = key();
  eq(await rv({ submissionKey: k }), { ok: true, duplicate: false });
  eq(await rv({ submissionKey: k }), { ok: true, duplicate: true });
  eq(await pendingReviewCount(db), 2);
});
await t("one connection cannot flood reviews (5 per hour)", async () => {
  let refused = 0;
  for (let i = 0; i < 8; i++) if (!(await rv({}, "spammer")).ok) refused++;
  eq(refused, 3);
});
await t("moderation: approve shows it, reject hides it, repeat is refused, all audited", async () => {
  const pending: any[] = await listReviewsAdmin(db, "pending");
  const first = pending[pending.length - 1].id;
  eq(await moderateReview(db, admin, first, "approved"), { ok: true });
  eq(await moderateReview(db, admin, first, "approved"), { ok: false, error: "already_in_status" });
  eq(await moderateReview(db, admin, first, "maybe"), { ok: false, error: "invalid_status" });
  eq(await moderateReview(db, admin, "nope", "approved"), { ok: false, error: "not_found" });
  const a = await approvedReviews(db, "A");
  eq([a.count, a.average, a.reviews[0].author_name], [1, 5, "Sana"]);
  eq(await moderateReview(db, admin, first, "rejected"), { ok: true });
  eq((await approvedReviews(db, "A")).count, 0);
  eq((await row("SELECT COUNT(*) c FROM admin_audit_log WHERE action='review_moderate'")).c, 2);
});
await t("average is rounded to one decimal and only counts approved reviews; markup is kept as plain text", async () => {
  await db.prepare("DELETE FROM reviews").run();
  const ratings = [5, 4, 4];
  for (const r of ratings) await rv({ rating: r, body: "<script>alert(1)</script> nice seeds" }, `ip-${r}-${Math.random()}`);
  for (const x of (await listReviewsAdmin(db, "pending")) as any[]) await moderateReview(db, admin, x.id, "approved");
  await rv({ rating: 1, body: "pending one, should not count" }, "ip-z");
  const a = await approvedReviews(db, "A");
  eq([a.count, a.average], [3, 4.3]);
  eq(a.reviews[0].body.includes("<script>"), true); // stored as text; the page escapes it when drawing
});

// ------------------------------------------------------------ shop details
await t("shop info: placeholders count as empty, email is validated, return policy keeps line breaks", async () => {
  await updateSettings(db, admin, { business_email: "[BUSINESS_EMAIL]", return_policy: "[RETURN_POLICY]" });
  eq(await getShopInfo(db), { whatsappNumber: null, businessEmail: null, businessAddress: null, returnPolicy: null });
  eq((await updateSettings(db, admin, { business_email: "not-an-email" })).ok, false);
  eq((await updateSettings(db, admin, { return_policy: "x".repeat(3001) })).ok, false);
  eq((await updateSettings(db, admin, { business_email: "shop@example.test", business_address: "Shop 1\nKarachi", return_policy: "Line one\nLine two" })).ok, true);
  const i = await getShopInfo(db);
  eq([i.businessEmail, i.businessAddress, i.returnPolicy], ["shop@example.test", "Shop 1\nKarachi", "Line one\nLine two"]);
});

await dispose();
const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
