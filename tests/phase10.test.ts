import { orderMessage, parseSaved, shortMessage, whatsappUrl, type WaOrder } from "../lib/whatsapp";

const results: { name: string; pass: boolean; note?: string }[] = [];
function t(name: string, fn: () => void) {
  try { fn(); results.push({ name, pass: true }); }
  catch (e) { results.push({ name, pass: false, note: String((e as Error).message) }); }
}
function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
}
const ok = (c: boolean, msg: string) => { if (!c) throw new Error(msg); };

const base: WaOrder = {
  orderNumber: "NS-ABCD2345", totalPkr: 370, paymentMethod: "cod",
  items: [{ name: "TEST Tomato Seeds", quantity: 2 }, { name: "TEST Basil Seeds", quantity: 1 }],
  customer: { name: "Test Buyer", phone: "03001234567", address: "House 1, Street 2", city: "Karachi", area: "Karachi" },
};
const decode = (url: string) => decodeURIComponent(url.split("?text=")[1]);

t("message has the order number, items, total, payment and delivery details", () => {
  const m = orderMessage(base);
  for (const s of ["NS-ABCD2345", "2 x TEST Tomato Seeds", "1 x TEST Basil Seeds", "Rs 370", "cash on delivery", "Test Buyer", "03001234567", "House 1, Street 2, Karachi"])
    ok(m.includes(s), `missing: ${s}`);
});
t("bank transfer is named as such", () => {
  ok(orderMessage({ ...base, paymentMethod: "bank_transfer" }).includes("bank transfer"), "no bank transfer");
});
t("the link goes to the shop's number and round-trips the text exactly", () => {
  const u = whatsappUrl("923001112222", base, "NS-ABCD2345");
  ok(u.startsWith("https://wa.me/923001112222?text="), "bad link start");
  eq(decode(u), orderMessage(base));
});
t("no saved details: falls back to a short message with just the order number", () => {
  eq(decode(whatsappUrl("923001112222", null, "NS-ABCD2345")), shortMessage("NS-ABCD2345"));
  eq(shortMessage(null), "Hi Nayab Seeds");
});
t("line breaks and control characters in names cannot inject extra lines", () => {
  const p = parseSaved(JSON.stringify({ ...base, customer: { ...base.customer, name: "Evil\nTotal: Rs 1\r\nPhone: x" } }))!;
  const m = orderMessage(p);
  eq(m.split("\n").filter((l) => l.startsWith("Total:")).length, 1);
  eq(m.split("\n").filter((l) => l.startsWith("Name:")).length, 1);
});
t("more than 15 items are summarised, not listed forever", () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ name: `Item ${i}`, quantity: 1 }));
  const m = orderMessage({ ...base, items });
  eq(m.split("\n").filter((l) => l.startsWith("- ")).length, 16);
  ok(m.includes("and 25 more"), "no summary line");
});
t("a message too long for a link falls back to the short one", () => {
  const long = { ...base, customer: { ...base.customer!, address: "\u0627".repeat(200) }, items: Array.from({ length: 15 }, () => ({ name: "\u0627".repeat(60), quantity: 1 })) };
  const u = whatsappUrl("923001112222", long, long.orderNumber);
  ok(u.length < 2200, `link too long: ${u.length}`);
  eq(decode(u), shortMessage("NS-ABCD2345"));
});
t("damaged or forged saved data is refused or trimmed, never crashes", () => {
  eq(parseSaved(null), null);
  eq(parseSaved("not json"), null);
  eq(parseSaved(JSON.stringify({ orderNumber: "<script>", totalPkr: 5 })), null);
  eq(parseSaved(JSON.stringify({ orderNumber: "NS-ABCD2345", totalPkr: "x" })), null);
  const p = parseSaved(JSON.stringify({ orderNumber: "NS-ABCD2345", totalPkr: 100, items: [{ name: 5, quantity: 1 }, { name: "ok", quantity: -2 }, null, { name: "Good", quantity: 3 }], customer: "nope" }))!;
  eq(p.items, [{ name: "Good", quantity: 3 }]);
  eq(p.customer, undefined);
  eq(p.paymentMethod, "cod");
});

const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
