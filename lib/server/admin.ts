import type { D1Database } from "./d1";
import type { Admin } from "./access";
import { cleanText } from "./validate";

export const STATUSES = [
  "pending_confirmation", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned",
] as const;
export type Status = (typeof STATUSES)[number];

export async function listOrders(db: D1Database, status?: string, limit = 50, offset = 0) {
  const lim = Math.min(Math.max(Math.trunc(limit) || 50, 1), 100);
  const off = Math.max(Math.trunc(offset) || 0, 0);
  const hasFilter = status && (STATUSES as readonly string[]).includes(status);
  const sql = `SELECT id, order_number, status, payment_method, payment_status, customer_name, phone, city,
                      total_pkr, created_at FROM orders ${hasFilter ? "WHERE status = ?1" : ""}
                ORDER BY created_at DESC LIMIT ${lim} OFFSET ${off}`;
  const stmt = hasFilter ? db.prepare(sql).bind(status) : db.prepare(sql);
  return (await stmt.all()).results;
}

export async function getOrder(db: D1Database, id: string) {
  const order = await db.prepare("SELECT * FROM orders WHERE id = ?1").bind(id).first();
  if (!order) return null;
  const items = (await db.prepare("SELECT * FROM order_items WHERE order_id = ?1").bind(id).all()).results;
  const history = (await db.prepare("SELECT * FROM order_status_history WHERE order_id = ?1 ORDER BY id").bind(id).all()).results;
  return { order, items, history };
}

export type ActionResult = { ok: true } | { ok: false; error: string };

// Confirming moves stock automatically (a database trigger does it in the same
// transaction), but only an admin can trigger it. Status rules are in the DB.
export async function setOrderStatus(
  db: D1Database,
  admin: Admin,
  orderId: string,
  to: unknown,
  note?: unknown
): Promise<ActionResult> {
  if (typeof to !== "string" || !(STATUSES as readonly string[]).includes(to) || to === "pending_confirmation")
    return { ok: false, error: "invalid_status" };
  const cur = await db.prepare("SELECT status FROM orders WHERE id = ?1").bind(orderId).first<{ status: string }>();
  if (!cur) return { ok: false, error: "not_found" };
  if (cur.status === to) return { ok: false, error: "already_in_status" };
  const n = note ? cleanText(note, 300) : null;
  try {
    const res = await db.batch([
      db
        .prepare(
          `UPDATE orders SET status = ?1, last_actor = ?2, last_note = ?3,
                  confirmed_at = CASE WHEN ?1 = 'confirmed' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE confirmed_at END
            WHERE id = ?4 AND status = ?5 AND status <> ?1`
        )
        .bind(to, admin.email, n, orderId, cur.status),
      db
        .prepare(
          `INSERT INTO admin_audit_log (actor, action, target, detail)
           SELECT ?1, 'order_status', ?2, ?3 WHERE changes() > 0`
        )
        .bind(admin.email, orderId, `${cur.status} -> ${to}`),
    ]);
    if ((res[0].meta.changes ?? 0) === 0) return { ok: false, error: "conflict" };
    return { ok: true };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (msg.includes("illegal_transition")) return { ok: false, error: "illegal_transition" };
    return { ok: false, error: "failed" };
  }
}

// Manual stock correction (new stock arrived, damaged seeds, recount).
export async function adjustStock(
  db: D1Database,
  admin: Admin,
  productId: string,
  delta: unknown,
  reason: unknown
): Promise<ActionResult> {
  if (typeof delta !== "number" || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000)
    return { ok: false, error: "invalid_delta" };
  const why = cleanText(reason, 200);
  if (!why) return { ok: false, error: "reason_required" };
  try {
    const res = await db.batch([
      db
        .prepare(`UPDATE products SET stock_on_hand = stock_on_hand + ?1,
                         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?2`)
        .bind(delta, productId),
      db
        .prepare(`INSERT INTO stock_adjustments (product_id, delta, reason, actor)
                  SELECT ?1, ?2, ?3, ?4 WHERE changes() > 0`)
        .bind(productId, delta, why, admin.email),
      db
        .prepare(`INSERT INTO admin_audit_log (actor, action, target, detail)
                  SELECT ?1, 'stock_adjust', ?2, ?3 WHERE changes() > 0`)
        .bind(admin.email, productId, `${delta}: ${why}`),
    ]);
    if ((res[0].meta.changes ?? 0) === 0) return { ok: false, error: "not_found" };
    return { ok: true };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (msg.includes("CHECK constraint failed")) return { ok: false, error: "below_reserved_or_zero" };
    return { ok: false, error: "failed" };
  }
}
