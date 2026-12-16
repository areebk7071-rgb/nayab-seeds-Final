import type { D1Database, D1PreparedStatement } from "./d1";
import { allow } from "./ratelimit";
import { checkCoupon } from "./coupons";
import { cleanText, normalizePhone, validEmail } from "./validate";

export type CreateOrderInput = {
  submissionKey: unknown;
  items: unknown;
  paymentMethod: unknown;
  shippingZoneId: unknown;
  couponCode?: unknown;
  customer: {
    name: unknown;
    phone: unknown;
    email?: unknown;
    address: unknown;
    city: unknown;
    province?: unknown;
    notes?: unknown;
  };
};

export type CreateOrderResult =
  | { ok: true; orderNumber: string; duplicate: boolean; totalPkr: number }
  | { ok: false; error: string; detail?: string };

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
function makeOrderNumber(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return "NS-" + [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

type ProductRow = {
  id: string;
  name: string;
  price_pkr: number;
  is_active: number;
  stock_on_hand: number;
  stock_reserved: number;
};

// The browser sends only product ids, quantities and customer details.
// Prices, shipping, totals and stock are decided here and enforced by the DB.
export async function createOrder(db: D1Database, input: CreateOrderInput): Promise<CreateOrderResult> {
  const key = typeof input.submissionKey === "string" ? input.submissionKey : "";
  if (!/^[A-Za-z0-9-]{16,64}$/.test(key)) return { ok: false, error: "invalid_submission_key" };

  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 30)
    return { ok: false, error: "invalid_items" };
  const wanted = new Map<string, number>();
  for (const it of input.items) {
    const id = (it as { productId?: unknown })?.productId;
    const qty = (it as { quantity?: unknown })?.quantity;
    if (typeof id !== "string" || id.length === 0 || id.length > 64) return { ok: false, error: "invalid_items" };
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 50)
      return { ok: false, error: "invalid_quantity" };
    wanted.set(id, (wanted.get(id) ?? 0) + qty);
  }
  for (const q of wanted.values()) if (q > 50) return { ok: false, error: "invalid_quantity" };

  if (input.paymentMethod !== "cod" && input.paymentMethod !== "bank_transfer")
    return { ok: false, error: "invalid_payment_method" };
  if (typeof input.shippingZoneId !== "string") return { ok: false, error: "invalid_shipping_zone" };

  const c = input.customer ?? ({} as CreateOrderInput["customer"]);
  const name = cleanText(c.name, 100);
  const phone = normalizePhone(c.phone);
  const address = cleanText(c.address, 300);
  const city = cleanText(c.city, 80);
  if (!name) return { ok: false, error: "invalid_name" };
  if (!phone) return { ok: false, error: "invalid_phone" };
  if (!address) return { ok: false, error: "invalid_address" };
  if (!city) return { ok: false, error: "invalid_city" };
  const email = c.email ? validEmail(c.email) : null;
  if (c.email && !email) return { ok: false, error: "invalid_email" };
  const province = c.province ? cleanText(c.province, 60) : null;
  const notes = c.notes ? cleanText(c.notes, 500) : null;

  // Same submission twice (double click, retry): return the first order.
  const existing = await db
    .prepare("SELECT order_number, total_pkr FROM orders WHERE submission_key = ?1")
    .bind(key)
    .first<{ order_number: string; total_pkr: number }>();
  if (existing) return { ok: true, orderNumber: existing.order_number, duplicate: true, totalPkr: existing.total_pkr };

  const ids = [...wanted.keys()];
  const placeholders = ids.map((_, i) => `?${i + 1}`).join(",");
  const { results: rows } = await db
    .prepare(
      `SELECT id, name, price_pkr, is_active, stock_on_hand, stock_reserved
         FROM products WHERE id IN (${placeholders})`
    )
    .bind(...ids)
    .all<ProductRow>();
  const byId = new Map(rows.map((r) => [r.id, r]));

  let subtotal = 0;
  for (const [id, qty] of wanted) {
    const p = byId.get(id);
    if (!p || !p.is_active) return { ok: false, error: "product_unavailable", detail: id };
    if (p.stock_on_hand - p.stock_reserved < qty) return { ok: false, error: "insufficient_stock", detail: id };
    subtotal += p.price_pkr * qty;
  }

  const zone = await db
    .prepare("SELECT fee_pkr, free_shipping_over_pkr FROM shipping_zones WHERE id = ?1 AND is_active = 1")
    .bind(input.shippingZoneId)
    .first<{ fee_pkr: number; free_shipping_over_pkr: number | null }>();
  if (!zone) return { ok: false, error: "invalid_shipping_zone" };

  const freeOver = zone.free_shipping_over_pkr;
  const shipping = freeOver != null && subtotal >= freeOver ? 0 : zone.fee_pkr;

  // The browser only names a coupon; the discount is worked out here and the
  // database refuses the order if it does not match the coupon rules.
  let couponCode: string | null = null;
  let discount = 0;
  if (typeof input.couponCode === "string" && input.couponCode.trim() !== "") {
    const cc = await checkCoupon(db, input.couponCode, subtotal);
    if (!cc.ok) return { ok: false, error: cc.error, detail: cc.minSubtotal !== undefined ? String(cc.minSubtotal) : undefined };
    couponCode = cc.code;
    discount = cc.discount;
  } else if (input.couponCode !== undefined && input.couponCode !== null && typeof input.couponCode !== "string") {
    return { ok: false, error: "invalid_coupon" };
  }
  const total = subtotal + shipping - discount;

  for (let attempt = 0; attempt < 3; attempt++) {
    const orderId = crypto.randomUUID();
    const orderNumber = makeOrderNumber();
    const stmts: D1PreparedStatement[] = [
      db
        .prepare(
          `INSERT INTO orders (id, order_number, submission_key, payment_method, customer_name, phone, email,
                               address, city, province, notes, shipping_zone_id, subtotal_pkr, shipping_pkr,
                               discount_pkr, total_pkr, coupon_code)
           VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)`
        )
        .bind(orderId, orderNumber, key, input.paymentMethod, name, phone, email, address, city, province,
              notes, input.shippingZoneId, subtotal, shipping, discount, total, couponCode),
    ];
    for (const [id, qty] of wanted) {
      const p = byId.get(id)!;
      stmts.push(
        db
          .prepare(
            `INSERT INTO order_items (id, order_id, product_id, product_name, unit_price_pkr, quantity)
             VALUES (?1,?2,?3,?4,?5,?6)`
          )
          .bind(crypto.randomUUID(), orderId, id, p.name, p.price_pkr, qty)
      );
    }
    try {
      await db.batch(stmts); // one transaction: all of it or none of it
      return { ok: true, orderNumber, duplicate: false, totalPkr: total };
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (msg.includes("orders.submission_key")) {
        const again = await db
          .prepare("SELECT order_number, total_pkr FROM orders WHERE submission_key = ?1")
          .bind(key)
          .first<{ order_number: string; total_pkr: number }>();
        if (again) return { ok: true, orderNumber: again.order_number, duplicate: true, totalPkr: again.total_pkr };
      }
      if (msg.includes("orders.order_number")) continue; // astronomically rare; try a new number
      if (msg.includes("price_changed")) return { ok: false, error: "price_changed" };
      if (msg.includes("product_unavailable")) return { ok: false, error: "product_unavailable" };
      if (msg.includes("coupon_exhausted") || msg.includes("coupon_invalid")) return { ok: false, error: "invalid_coupon" };
      if (msg.includes("CHECK constraint failed")) return { ok: false, error: "insufficient_stock" };
      return { ok: false, error: "order_failed" };
    }
  }
  return { ok: false, error: "order_failed" };
}

export type TrackResult =
  | {
      ok: true;
      order: {
        orderNumber: string;
        status: string;
        paymentStatus: string;
        paymentMethod: string;
        createdAt: string;
        subtotal: number;
        shipping: number;
        discount: number;
        total: number;
        items: { name: string; quantity: number; unitPrice: number }[];
        history: { status: string; at: string }[];
      };
    }
  | { ok: false; error: "not_found" | "rate_limited" | "invalid" };

// Order number + phone number. Same "not_found" whether the number is wrong,
// the phone is wrong or the order does not exist. Address, notes, email and
// payment proof are never returned.
export async function trackOrder(
  db: D1Database,
  orderNumber: unknown,
  phone: unknown,
  ipHash: string
): Promise<TrackResult> {
  const num = typeof orderNumber === "string" ? orderNumber.trim().toUpperCase() : "";
  const ph = normalizePhone(phone);
  if (!/^NS-[A-Z0-9]{8}$/.test(num) || !ph) return { ok: false, error: "invalid" };

  if (!(await allow(db, `track-ip:${ipHash}`, 10, 3600))) return { ok: false, error: "rate_limited" };
  if (!(await allow(db, `track-order:${num}`, 10, 3600))) return { ok: false, error: "rate_limited" };

  const o = await db
    .prepare(
      `SELECT id, order_number, status, payment_status, payment_method, created_at,
              subtotal_pkr, shipping_pkr, discount_pkr, total_pkr
         FROM orders WHERE order_number = ?1 AND phone = ?2`
    )
    .bind(num, ph)
    .first<{
      id: string; order_number: string; status: string; payment_status: string; payment_method: string;
      created_at: string; subtotal_pkr: number; shipping_pkr: number; discount_pkr: number; total_pkr: number;
    }>();
  if (!o) return { ok: false, error: "not_found" };

  const items = await db
    .prepare("SELECT product_name, quantity, unit_price_pkr FROM order_items WHERE order_id = ?1")
    .bind(o.id)
    .all<{ product_name: string; quantity: number; unit_price_pkr: number }>();
  const hist = await db
    .prepare("SELECT to_status, created_at FROM order_status_history WHERE order_id = ?1 ORDER BY id")
    .bind(o.id)
    .all<{ to_status: string; created_at: string }>();

  return {
    ok: true,
    order: {
      orderNumber: o.order_number,
      status: o.status,
      paymentStatus: o.payment_status,
      paymentMethod: o.payment_method,
      createdAt: o.created_at,
      subtotal: o.subtotal_pkr,
      shipping: o.shipping_pkr,
      discount: o.discount_pkr,
      total: o.total_pkr,
      items: items.results.map((i) => ({ name: i.product_name, quantity: i.quantity, unitPrice: i.unit_price_pkr })),
      history: hist.results.map((h) => ({ status: h.to_status, at: h.created_at })),
    },
  };
}
