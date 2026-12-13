import { getPlatformProxy } from "wrangler";
import { createOrder } from "../lib/server/orders";
import { listOrders, getOrder, setOrderStatus, setPaymentStatus, dashboardSummary } from "../lib/server/admin";
import { getAdminSettings, updateSettings } from "../lib/server/settings";
import { listProductsAdmin } from "../lib/server/catalogAdmin";
import { trackOrder } from "../lib/server/orders";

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
const key = () => `p5-key-${Date.now()}-${++n}-abcdefgh`;
const mk = (name: string, phone: string, items: any[], pm = "cod") => ({
  submissionKey: key(), items, paymentMethod: pm, shippingZoneId: "z1",
  customer: { name, phone, address: "House 1, Test Street", city: "Karachi" },
});

for (const tb of ["order_status_history","stock_adjustments","admin_audit_log","order_items","orders","products","shipping_zones","rate_limits","site_settings"])
  await db.prepare(`DELETE FROM ${tb}`).run();
await db.prepare("INSERT INTO shipping_zones (id,name,fee_pkr) VALUES ('z1','TEST ZONE',100)").run();
await db.prepare("INSERT INTO products (id,name,description,price_pkr,stock_on_hand,low_stock_threshold) VALUES ('A','Test Seed A','desc A',100,10,3),('B','Test Seed B',NULL,50,4,5)").run();

const o1: any = await createOrder(db, mk("TEST Alice", "03001111111", [{ productId: "A", quantity: 2 }]));
const o2: any = await createOrder(db, mk("TEST Bob_100%", "03002222222", [{ productId: "B", quantity: 1 }], "bank_transfer"));
const id = async (num: string) => (await row("SELECT id FROM orders WHERE order_number=?1", num)).id as string;

await t("order search: by number, phone, name; % and _ are literal; status filter works", async () => {
  eq((await listOrders(db, undefined, 50, 0, o1.orderNumber) as any[]).map((o) => o.order_number), [o1.orderNumber]);
  eq((await listOrders(db, undefined, 50, 0, "03002222") as any[]).map((o) => o.order_number), [o2.orderNumber]);
  eq((await listOrders(db, undefined, 50, 0, "alice") as any[]).length, 1);
  eq((await listOrders(db, undefined, 50, 0, "%") as any[]).map((o) => o.order_number), [o2.orderNumber]);
  eq((await listOrders(db, undefined, 50, 0, "'; DROP TABLE orders;--") as any[]).length, 0);
  eq((await listOrders(db, "pending_confirmation") as any[]).length, 2);
  eq((await listOrders(db, "shipped") as any[]).length, 0);
  eq((await listOrders(db, "bogus") as any[]).length, 2);
});
await t("order detail includes items and history; unknown id is null", async () => {
  const d: any = await getOrder(db, await id(o1.orderNumber));
  eq([d.order.order_number, d.items.length, d.history.length], [o1.orderNumber, 1, 1]);
  eq(await getOrder(db, "nope"), null);
});
await t("dashboard: counts, today's value (excluding cancelled), low stock, awaiting list", async () => {
  let s: any = await dashboardSummary(db);
  eq(s.counts, { pending_confirmation: 2 });
  eq([s.today.orders, s.today.value_pkr], [2, 300 + 150]);
  // B: 4 on hand, 1 reserved = 3 available <= threshold 5 -> low. A: 8 available > 3 -> not low.
  eq(s.lowStock.map((p: any) => [p.id, p.available]), [["B", 3]]);
  eq(s.awaiting.length, 2);
  await setOrderStatus(db, admin, await id(o2.orderNumber), "cancelled");
  s = await dashboardSummary(db);
  eq([s.counts.cancelled, s.today.orders, s.today.value_pkr], [1, 1, 300]);
});
await t("admin product list now includes description, category id and image link", async () => {
  const p: any = (await listProductsAdmin(db) as any[]).find((x) => x.id === "A");
  eq(["description", "category_id", "image_url", "low_stock"].every((k) => k in p), true);
  eq(p.description, "desc A");
});
await t("confirming through the admin flow deducts stock; full path to delivered is legal; illegal jumps are refused", async () => {
  const oid = await id(o1.orderNumber);
  eq(await setOrderStatus(db, admin, oid, "shipped"), { ok: false, error: "illegal_transition" });
  eq(await setOrderStatus(db, admin, oid, "confirmed"), { ok: true });
  const p = await row("SELECT stock_on_hand h, stock_reserved r FROM products WHERE id='A'");
  eq([p.h, p.r], [8, 0]);
  for (const s of ["processing", "shipped", "delivered"]) eq(await setOrderStatus(db, admin, oid, s), { ok: true }, s);
  eq((await getOrder(db, oid) as any).history.map((h: any) => h.to_status), ["pending_confirmation", "confirmed", "processing", "shipped", "delivered"]);
});
await t("tracking shows the new status to the customer but never the address", async () => {
  const r: any = await trackOrder(db, o1.orderNumber, "0300 1111111", "iphash-1");
  eq([r.ok, r.order.status], [true, "delivered"]);
  eq(JSON.stringify(r).includes("Test Street"), false);
  eq(((await trackOrder(db, o1.orderNumber, "03009999999", "iphash-1")) as any).error, "not_found");
});
await t("payment status: legal moves audited; illegal and repeated moves refused", async () => {
  const o3: any = await createOrder(db, mk("TEST Carol", "03003333333", [{ productId: "A", quantity: 1 }], "bank_transfer"));
  const oid = await id(o3.orderNumber);
  eq(await setPaymentStatus(db, admin, oid, "refunded"), { ok: false, error: "illegal_payment_transition" });
  eq(await setPaymentStatus(db, admin, oid, "awaiting_verification"), { ok: true });
  eq(await setPaymentStatus(db, admin, oid, "awaiting_verification"), { ok: false, error: "already_in_status" });
  eq(await setPaymentStatus(db, admin, oid, "paid"), { ok: true });
  eq(await setPaymentStatus(db, admin, oid, "banana"), { ok: false, error: "invalid_payment_status" });
  eq(await setPaymentStatus(db, admin, "nope", "paid"), { ok: false, error: "not_found" });
  eq((await row("SELECT payment_status p FROM orders WHERE id=?1", oid)).p, "paid");
  eq((await row("SELECT COUNT(*) c FROM admin_audit_log WHERE action='payment_status' AND target=?1", oid)).c, 2);
  eq(await setPaymentStatus(db, admin, oid, "refunded"), { ok: true });
  eq(await setPaymentStatus(db, admin, oid, "paid"), { ok: false, error: "illegal_payment_transition" });
});
await t("a cancelled order cannot be marked paid", async () => {
  const o4: any = await createOrder(db, mk("TEST Dan", "03004444444", [{ productId: "A", quantity: 1 }], "bank_transfer"));
  const oid = await id(o4.orderNumber);
  await setOrderStatus(db, admin, oid, "cancelled");
  eq(await setPaymentStatus(db, admin, oid, "paid"), { ok: false, error: "illegal_payment_transition" });
  // Dan's reservation is released by the cancel; only Carol's pending unit stays reserved.
  eq((await row("SELECT stock_reserved r FROM products WHERE id='A'")).r, 1);
});
await t("admin settings show raw saved values, empty for unset", async () => {
  eq((await getAdminSettings(db)).bank_name, "");
  await updateSettings(db, admin, { bank_name: "[BANK_NAME]", whatsapp_number: "923001234567" });
  const s = await getAdminSettings(db);
  eq([s.bank_name, s.whatsapp_number, s.turnstile_site_key], ["[BANK_NAME]", "923001234567", ""]);
});

await dispose();
const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
