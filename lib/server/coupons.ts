import type { D1Database } from "./d1";
import type { Admin } from "./access";
import { intInRange } from "./validate";

type CouponRow = {
  code: string; kind: "percent" | "fixed"; value: number; min_subtotal_pkr: number;
  max_uses: number | null; used_count: number; expires_at: string | null; is_active: number;
};

export type CouponCheck =
  | { ok: true; code: string; discount: number }
  | { ok: false; error: "invalid_coupon" | "coupon_min_subtotal"; minSubtotal?: number };

export const normalizeCode = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const c = v.trim().toUpperCase();
  return /^[A-Z0-9_-]{3,30}$/.test(c) ? c : null;
};

// Whole rupees, rounded down, never more than the items cost.
export function discountFor(kind: "percent" | "fixed", value: number, subtotal: number): number {
  return kind === "percent" ? Math.floor((subtotal * value) / 100) : Math.min(value, subtotal);
}

// Same answer for unknown, switched-off, expired and used-up codes, so codes
// cannot be probed. The database re-checks everything when the order is saved.
export async function checkCoupon(db: D1Database, rawCode: unknown, subtotal: number): Promise<CouponCheck> {
  const code = normalizeCode(rawCode);
  if (!code) return { ok: false, error: "invalid_coupon" };
  const c = await db.prepare("SELECT * FROM coupons WHERE code = ?1").bind(code).first<CouponRow>();
  if (!c || !c.is_active) return { ok: false, error: "invalid_coupon" };
  if (c.expires_at && c.expires_at <= new Date().toISOString()) return { ok: false, error: "invalid_coupon" };
  if (c.max_uses != null && c.used_count >= c.max_uses) return { ok: false, error: "invalid_coupon" };
  if (subtotal < c.min_subtotal_pkr) return { ok: false, error: "coupon_min_subtotal", minSubtotal: c.min_subtotal_pkr };
  return { ok: true, code: c.code, discount: discountFor(c.kind, c.value, subtotal) };
}

// ------------------------------------------------------------------- admin
export async function listCouponsAdmin(db: D1Database) {
  return (await db.prepare("SELECT * FROM coupons ORDER BY created_at DESC LIMIT 200").all()).results;
}

export type NewCoupon = {
  code?: unknown; kind?: unknown; value?: unknown; minSubtotal?: unknown; maxUses?: unknown; expiresOn?: unknown;
};

export async function createCoupon(
  db: D1Database, admin: Admin, p: NewCoupon
): Promise<{ ok: true } | { ok: false; error: string }> {
  const code = normalizeCode(p.code);
  if (!code) return { ok: false, error: "invalid_code" };
  if (p.kind !== "percent" && p.kind !== "fixed") return { ok: false, error: "invalid_kind" };
  const value = intInRange(p.value, 1, p.kind === "percent" ? 100 : 1_000_000);
  if (value === null) return { ok: false, error: "invalid_value" };
  const min = p.minSubtotal === undefined || p.minSubtotal === null ? 0 : intInRange(p.minSubtotal, 0, 10_000_000);
  if (min === null) return { ok: false, error: "invalid_min_subtotal" };
  const max = p.maxUses === undefined || p.maxUses === null ? null : intInRange(p.maxUses, 1, 1_000_000);
  if (p.maxUses !== undefined && p.maxUses !== null && max === null) return { ok: false, error: "invalid_max_uses" };
  let expires: string | null = null;
  if (p.expiresOn !== undefined && p.expiresOn !== null && p.expiresOn !== "") {
    if (typeof p.expiresOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.expiresOn)) return { ok: false, error: "invalid_expiry" };
    const d = new Date(`${p.expiresOn}T23:59:59+05:00`); // end of that day in Pakistan
    if (Number.isNaN(d.getTime())) return { ok: false, error: "invalid_expiry" };
    expires = d.toISOString();
  }
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO coupons (code, kind, value, min_subtotal_pkr, max_uses, expires_at) VALUES (?1,?2,?3,?4,?5,?6)`
      ).bind(code, p.kind, value, min, max, expires),
      db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) VALUES (?1,'coupon_create',?2,?3)`)
        .bind(admin.email, code, `${p.kind} ${value}, min ${min}, max uses ${max ?? "none"}, expires ${expires ?? "never"}`),
    ]);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e as Error).message).includes("UNIQUE") ? "duplicate_name" : "invalid_value" };
  }
}

// Coupons are switched off, never deleted: past orders keep pointing at them.
export async function setCouponActive(
  db: D1Database, admin: Admin, code: string, active: unknown
): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = normalizeCode(code);
  if (!c) return { ok: false, error: "not_found" };
  if (typeof active !== "boolean") return { ok: false, error: "invalid_value" };
  const res = await db.batch([
    db.prepare("UPDATE coupons SET is_active = ?1 WHERE code = ?2").bind(active ? 1 : 0, c),
    db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) SELECT ?1,'coupon_update',?2,?3 WHERE changes() > 0`)
      .bind(admin.email, c, active ? "activated" : "deactivated"),
  ]);
  return (res[0].meta.changes ?? 0) === 0 ? { ok: false, error: "not_found" } : { ok: true };
}
