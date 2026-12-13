import { getPlatformProxy } from "wrangler";
import { createOrder } from "../lib/server/orders";
import { getPublicSettings, updateSettings } from "../lib/server/settings";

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
const key = () => `p4-key-${Date.now()}-${++n}-abcdefgh`;
const cust = { name: "Test Buyer", phone: "0300 1234567", address: "House 1, Test Street", city: "Karachi" };

for (const tb of ["order_status_history","stock_adjustments","admin_audit_log","order_items","orders","products","shipping_zones","rate_limits","site_settings"])
  await db.prepare(`DELETE FROM ${tb}`).run();
await db.prepare("INSERT INTO shipping_zones (id,name,fee_pkr,free_shipping_over_pkr) VALUES ('z1','TEST ZONE',200,1000)").run();
await db.prepare("INSERT INTO products (id,name,price_pkr,stock_on_hand) VALUES ('A','Test Seed A',500,10)").run();

await t("order result includes the server-calculated total, also for a repeated submission", async () => {
  const k = key();
  const body = { submissionKey: k, items: [{ productId: "A", quantity: 1 }], paymentMethod: "cod", shippingZoneId: "z1", customer: cust };
  const a: any = await createOrder(db, body);
  eq([a.ok, a.totalPkr, a.duplicate], [true, 700, false]);
  const b: any = await createOrder(db, body);
  eq([b.ok, b.totalPkr, b.duplicate, b.orderNumber], [true, 700, true, a.orderNumber]);
  eq((await row("SELECT COUNT(*) c FROM orders WHERE submission_key=?1", k)).c, 1);
});
await t("free shipping total and bank transfer orders are stored correctly", async () => {
  const a: any = await createOrder(db, { submissionKey: key(), items: [{ productId: "A", quantity: 2 }], paymentMethod: "bank_transfer", shippingZoneId: "z1", customer: cust });
  eq([a.ok, a.totalPkr], [true, 1000]);
  const o = await row("SELECT payment_method m, payment_status s, status st, shipping_pkr sh FROM orders WHERE order_number=?1", a.orderNumber);
  eq([o.m, o.s, o.st, o.sh], ["bank_transfer", "unpaid", "pending_confirmation", 0]);
});

await t("settings: empty database gives no bank, no site key, no whatsapp", async () => {
  eq(await getPublicSettings(db), { turnstileSiteKey: null, whatsappNumber: null, bank: null });
});
await t("settings: placeholders like [BANK_NAME] are ignored; bank needs all three details", async () => {
  await db.prepare("INSERT INTO site_settings (key,value) VALUES ('bank_name','[BANK_NAME]'),('bank_account_title','Nayab Seeds'),('bank_account_number','[BANK_DETAILS]')").run();
  eq((await getPublicSettings(db)).bank, null);
  await db.prepare("UPDATE site_settings SET value='Test Bank' WHERE key='bank_name'").run();
  await db.prepare("UPDATE site_settings SET value='PK00TEST0000000000' WHERE key='bank_account_number'").run();
  eq((await getPublicSettings(db)).bank, { name: "Test Bank", accountTitle: "Nayab Seeds", accountNumber: "PK00TEST0000000000", instructions: null });
});
await t("updateSettings: valid values saved and audited; empty value clears; bad input refused", async () => {
  eq(await updateSettings(db, admin, { turnstile_site_key: "0xTESTKEY_abc-123", whatsapp_number: "923001234567", bank_instructions: "Line one\nLine two" }), { ok: true, changed: ["turnstile_site_key", "whatsapp_number", "bank_instructions"] });
  const s = await getPublicSettings(db);
  eq([s.turnstileSiteKey, s.whatsappNumber, s.bank?.instructions], ["0xTESTKEY_abc-123", "923001234567", "Line one\nLine two"]);
  eq((await row("SELECT detail d FROM admin_audit_log WHERE action='settings_update'")).d, "turnstile_site_key, whatsapp_number, bank_instructions");
  eq(await updateSettings(db, admin, { bank_instructions: "" }), { ok: true, changed: ["bank_instructions"] });
  eq((await getPublicSettings(db)).bank?.instructions, null);
  const bad: [any, string][] = [
    [{ whatsapp_number: "+92 300" }, "invalid_value"], [{ turnstile_site_key: "short" }, "invalid_value"],
    [{ bank_name: 5 }, "invalid_value"], [{ bank_name: "x".repeat(101) }, "invalid_value"],
    [{ evil_key: "x" }, "unknown_setting"], [{}, "nothing_to_update"],
  ];
  for (const [p, e] of bad) eq((await updateSettings(db, admin, p) as any).error, e, JSON.stringify(p));
});
await t("updateSettings is all-or-nothing: one bad value saves none of the others", async () => {
  const before = await getPublicSettings(db);
  const r: any = await updateSettings(db, admin, { bank_name: "Changed Bank", whatsapp_number: "not-a-number" });
  eq(r.ok, false);
  eq(await getPublicSettings(db), before);
});

await dispose();
const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
