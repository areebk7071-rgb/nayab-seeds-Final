import type { D1Database } from "./d1";
import type { Admin } from "./access";
import { allow } from "./ratelimit";
import { cleanMultiline, cleanText, intInRange } from "./validate";

export type ReviewInput = { productId: unknown; rating: unknown; name: unknown; body: unknown; submissionKey: unknown };

export async function submitReview(
  db: D1Database, input: ReviewInput, ipHash: string
): Promise<{ ok: true; duplicate: boolean } | { ok: false; error: string }> {
  const key = typeof input.submissionKey === "string" ? input.submissionKey : "";
  if (!/^[A-Za-z0-9-]{16,64}$/.test(key)) return { ok: false, error: "invalid_submission_key" };
  if (typeof input.productId !== "string" || !input.productId || input.productId.length > 64) return { ok: false, error: "invalid_product" };
  const rating = intInRange(input.rating, 1, 5);
  if (rating === null) return { ok: false, error: "invalid_rating" };
  const name = cleanText(input.name, 60);
  if (!name) return { ok: false, error: "invalid_name" };
  const body = cleanMultiline(input.body, 1000);
  if (!body || body.length < 5) return { ok: false, error: "invalid_body" };

  const dup = await db.prepare("SELECT 1 AS x FROM reviews WHERE submission_key = ?1").bind(key).first();
  if (dup) return { ok: true, duplicate: true };
  if (!(await allow(db, `review-ip:${ipHash}`, 5, 3600))) return { ok: false, error: "rate_limited" };

  const product = await db.prepare("SELECT 1 AS x FROM products WHERE id = ?1 AND is_active = 1").bind(input.productId).first();
  if (!product) return { ok: false, error: "invalid_product" };
  try {
    await db
      .prepare(`INSERT INTO reviews (id, product_id, rating, author_name, body, submission_key) VALUES (?1,?2,?3,?4,?5,?6)`)
      .bind(crypto.randomUUID(), input.productId, rating, name, body, key)
      .run();
    return { ok: true, duplicate: false };
  } catch (e) {
    if (String((e as Error).message).includes("submission_key")) return { ok: true, duplicate: true };
    return { ok: false, error: "review_failed" };
  }
}

// Only approved reviews are ever shown to shoppers.
export async function approvedReviews(db: D1Database, productId: string) {
  const list = (
    await db
      .prepare(
        `SELECT author_name, rating, body, created_at FROM reviews
          WHERE product_id = ?1 AND status = 'approved' ORDER BY created_at DESC LIMIT 50`
      )
      .bind(productId.slice(0, 64))
      .all<{ author_name: string; rating: number; body: string; created_at: string }>()
  ).results;
  const s = await db
    .prepare(`SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE product_id = ?1 AND status = 'approved'`)
    .bind(productId.slice(0, 64))
    .first<{ n: number; avg: number | null }>();
  return { reviews: list, count: s?.n ?? 0, average: s?.avg != null ? Math.round(s.avg * 10) / 10 : null };
}

export async function listReviewsAdmin(db: D1Database, status?: string) {
  const valid = status === "pending" || status === "approved" || status === "rejected";
  const sql = `SELECT r.id, r.product_id, p.name AS product_name, r.rating, r.author_name, r.body, r.status, r.created_at
                 FROM reviews r JOIN products p ON p.id = r.product_id
                ${valid ? "WHERE r.status = ?1" : ""} ORDER BY r.created_at DESC LIMIT 200`;
  const st = db.prepare(sql);
  return (await (valid ? st.bind(status) : st).all()).results;
}

export async function moderateReview(
  db: D1Database, admin: Admin, id: string, status: unknown
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (status !== "approved" && status !== "rejected" && status !== "pending") return { ok: false, error: "invalid_status" };
  const res = await db.batch([
    db.prepare(
      `UPDATE reviews SET status = ?1, moderated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), moderated_by = ?2
        WHERE id = ?3 AND status <> ?1`
    ).bind(status, admin.email, id),
    db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) SELECT ?1,'review_moderate',?2,?3 WHERE changes() > 0`)
      .bind(admin.email, id, status),
  ]);
  if ((res[0].meta.changes ?? 0) > 0) return { ok: true };
  const exists = await db.prepare("SELECT status FROM reviews WHERE id = ?1").bind(id).first();
  return { ok: false, error: exists ? "already_in_status" : "not_found" };
}

export async function pendingReviewCount(db: D1Database): Promise<number> {
  return (await db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'").first<{ n: number }>())?.n ?? 0;
}
