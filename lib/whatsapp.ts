// Builds the WhatsApp message a customer sends after placing an order.
// The order itself is already saved by the server (stock reserved, prices
// checked). This message is only a convenience for the customer and the shop:
// nothing in it is trusted, and nothing in it can change an order.

export type WaOrder = {
  orderNumber: string;
  totalPkr: number;
  paymentMethod: "cod" | "bank_transfer";
  items?: { name: string; quantity: number }[];
  customer?: { name: string; phone: string; address: string; city: string; area?: string };
};

const MAX_ITEMS = 15;
const MAX_ENCODED = 1800; // keeps the wa.me link comfortably short

// One line of plain text: no line breaks or control characters, capped length.
const line = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

const money = (n: number) => `Rs ${n.toLocaleString("en-PK")}`;
const ORDER_NO = /^NS-[A-Z0-9]{8}$/;

// Read back what checkout stored in this browser tab. Anything unexpected is
// dropped, so a damaged or edited value can only make the message shorter.
export function parseSaved(raw: string | null): WaOrder | null {
  if (!raw) return null;
  let d: any;
  try { d = JSON.parse(raw); } catch { return null; }
  if (!d || typeof d.orderNumber !== "string" || !ORDER_NO.test(d.orderNumber)) return null;
  if (typeof d.totalPkr !== "number" || !Number.isFinite(d.totalPkr)) return null;
  const out: WaOrder = {
    orderNumber: d.orderNumber,
    totalPkr: d.totalPkr,
    paymentMethod: d.paymentMethod === "bank_transfer" ? "bank_transfer" : "cod",
  };
  if (Array.isArray(d.items)) {
    out.items = d.items
      .filter((i: any) => i && typeof i.name === "string" && Number.isInteger(i.quantity) && i.quantity > 0)
      .slice(0, 50)
      .map((i: any) => ({ name: line(i.name, 60), quantity: i.quantity }));
  }
  const c = d.customer;
  if (c && typeof c === "object") {
    out.customer = {
      name: line(c.name, 80), phone: line(c.phone, 30), address: line(c.address, 200),
      city: line(c.city, 60), area: line(c.area, 60) || undefined,
    };
  }
  return out;
}

export function shortMessage(orderNumber: string | null): string {
  return orderNumber
    ? `Hi Nayab Seeds, I placed an order on the website. My order number is ${orderNumber}.`
    : "Hi Nayab Seeds";
}

export function orderMessage(o: WaOrder): string {
  const pay = o.paymentMethod === "cod" ? "cash on delivery" : "bank transfer";
  const rows = [`Hi Nayab Seeds, I just placed an order on the website.`, `Order number: ${o.orderNumber}`];
  if (o.items && o.items.length > 0) {
    rows.push("Items:");
    for (const i of o.items.slice(0, MAX_ITEMS)) rows.push(`- ${i.quantity} x ${i.name}`);
    if (o.items.length > MAX_ITEMS) rows.push(`- and ${o.items.length - MAX_ITEMS} more`);
  }
  rows.push(`Total: ${money(o.totalPkr)} (${pay})`);
  const c = o.customer;
  if (c) {
    if (c.name) rows.push(`Name: ${c.name}`);
    if (c.phone) rows.push(`Phone: ${c.phone}`);
    const where = [c.address, c.city].filter(Boolean).join(", ");
    if (where) rows.push(`Delivery to: ${where}`);
  }
  rows.push("Please confirm my order. Thank you!");
  return rows.join("\n");
}

// The link to open. Falls back to the short message if the full one is too long.
export function whatsappUrl(number: string, order: WaOrder | null, orderNumber: string | null): string {
  const full = order ? orderMessage(order) : shortMessage(orderNumber);
  const text = encodeURIComponent(full).length <= MAX_ENCODED ? full : shortMessage(order?.orderNumber ?? orderNumber);
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
