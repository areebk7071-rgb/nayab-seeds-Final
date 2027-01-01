import { getPlatformProxy } from "wrangler";
import { alertsConfigured, newOrderAlert, sendTelegram } from "../lib/server/notify";
import { createOrder } from "../lib/server/orders";

const results: { name: string; pass: boolean; note?: string }[] = [];
async function t(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push({ name, pass: true }); }
  catch (e) { results.push({ name, pass: false, note: String((e as Error).message) }); }
}
function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
}
const ok = (c: boolean, msg: string) => { if (!c) throw new Error(msg); };

const { dispose, env } = await getPlatformProxy<{ DB: any }>({ configPath: "wrangler.jsonc" });
const db = env.DB;

const TOKEN = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; // fake, shaped like a real one
const good = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: "987654321" };
type Call = { url: string; body: any };
const recorder = (status = 200) => {
  const calls: Call[] = [];
  const f = async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return new Response("{}", { status }); };
  return { calls, f };
};

await t("alerts count as set up only with a real-looking token and chat number", () => {
  eq(alertsConfigured(good), true);
  eq(alertsConfigured({ ...good, TELEGRAM_CHAT_ID: "-1001234567890" }), true); // group chats are negative
  eq(alertsConfigured({}), false);
  eq(alertsConfigured({ ...good, TELEGRAM_BOT_TOKEN: "abc" }), false);
  eq(alertsConfigured({ ...good, TELEGRAM_CHAT_ID: "not a number" }), false);
  eq(alertsConfigured({ TELEGRAM_BOT_TOKEN: TOKEN }), false);
});

await t("a message goes to Telegram's sendMessage with the chat number and plain text", async () => {
  const { calls, f } = recorder();
  eq(await sendTelegram(good, "hello", f), { ok: true });
  eq(calls.length, 1);
  eq(calls[0].url, `https://api.telegram.org/bot${TOKEN}/sendMessage`);
  eq(calls[0].body.chat_id, "987654321");
  eq(calls[0].body.text, "hello");
  eq("parse_mode" in calls[0].body, false); // plain text: shop text can never become markup
});

await t("not set up: nothing is sent", async () => {
  const { calls, f } = recorder();
  eq(await sendTelegram({}, "x", f), { ok: false, error: "alerts_not_configured" });
  eq(calls.length, 0);
});

await t("Telegram refusing or being unreachable is reported without leaking the token", async () => {
  const bad = recorder(401);
  eq(await sendTelegram(good, "x", bad.f), { ok: false, error: "alert_refused" });
  const boom = async (url: string) => { throw new Error(`failed to fetch ${url}`); };
  const r = await sendTelegram(good, "x", boom as any);
  eq(r, { ok: false, error: "alert_unreachable" });
  ok(!JSON.stringify(r).includes("AAAA"), "token leaked");
});

for (const tb of ["order_status_history","stock_adjustments","admin_audit_log","order_items","orders","reviews","coupons","products","shipping_zones"])
  await db.prepare(`DELETE FROM ${tb}`).run();
await db.prepare("INSERT INTO shipping_zones (id, name, fee_pkr) VALUES ('z1','TEST ZONE',100)").run();
await db.prepare("INSERT INTO products (id, name, description, price_pkr, stock_on_hand) VALUES ('p1','TEST Tomato Seeds','d',150,50),('p2','TEST Evil\nName Seeds','d',120,50)").run();
const place = async (key: string) => {
  const r: any = await createOrder(db, {
    submissionKey: key, items: [{ productId: "p1", quantity: 2 }, { productId: "p2", quantity: 1 }], paymentMethod: "cod", shippingZoneId: "z1",
    customer: { name: "Secret Buyer", phone: "03009998887", address: "Secret Street 42", city: "Karachi" },
  } as any);
  if (!r.ok) throw new Error("order failed: " + JSON.stringify(r));
  return r.orderNumber as string;
};

await t("the new-order alert has order number, total, payment, city and items, and none of the customer's personal details", async () => {
  const n = await place("alert-test-key-000001");
  const { calls, f } = recorder();
  await newOrderAlert(db, good, n, "https://shop.example/admin/orders", f);
  eq(calls.length, 1);
  const text: string = calls[0].body.text;
  for (const s of [n, "Rs 520", "cash on delivery", "Karachi", "2 x TEST Tomato Seeds", "https://shop.example/admin/orders"]) ok(text.includes(s), `missing: ${s}`);
  for (const s of ["Secret Buyer", "03009998887", "Secret Street"]) ok(!text.includes(s), `personal detail sent: ${s}`);
  ok(text.includes("1 x TEST Evil Name Seeds"), "line break in a product name was not flattened");
});

await t("alert problems never throw: Telegram down, not set up, or an unknown order", async () => {
  const n = await place("alert-test-key-000002");
  const down = async () => { throw new Error("network"); };
  await newOrderAlert(db, good, n, "u", down as any);
  const { calls, f } = recorder();
  await newOrderAlert(db, {}, n, "u", f);
  await newOrderAlert(db, good, "NS-ZZZZZZZZ", "u", f);
  eq(calls.length, 0);
});

await dispose();
const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
