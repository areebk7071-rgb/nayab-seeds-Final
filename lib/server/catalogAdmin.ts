import type { D1Database } from "./d1";
import type { Admin } from "./access";
import { cleanMultiline, cleanText, httpsUrl, intInRange } from "./validate";
import { imageRef } from "./images";

export type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const MAX_PRICE = 10_000_000;

function mapError(e: unknown, fallback = "failed"): string {
  const m = String((e as Error)?.message ?? e);
  if (m.includes("UNIQUE constraint failed")) return "duplicate_name";
  if (m.includes("FOREIGN KEY constraint failed")) return "invalid_reference";
  if (m.includes("CHECK constraint failed")) return "invalid_value";
  return fallback;
}

// ------------------------------------------------------------------ products
export type NewProduct = {
  name: unknown; description?: unknown; categoryId?: unknown; price: unknown;
  imageUrl?: unknown; stock?: unknown; isActive?: unknown; lowStockThreshold?: unknown;
};

export async function createProduct(db: D1Database, admin: Admin, p: NewProduct): Promise<Res<{ id: string }>> {
  const name = cleanText(p.name, 200);
  const price = intInRange(p.price, 0, MAX_PRICE);
  if (!name) return { ok: false, error: "invalid_name" };
  if (price === null) return { ok: false, error: "invalid_price" };
  const description = p.description ? cleanMultiline(p.description, 5000) : null;
  if (p.description && !description) return { ok: false, error: "invalid_description" };
  const image = p.imageUrl ? imageRef(p.imageUrl, httpsUrl) : null;
  if (p.imageUrl && !image) return { ok: false, error: "invalid_image_url" };
  const stock = p.stock === undefined ? 0 : intInRange(p.stock, 0, 1_000_000);
  if (stock === null) return { ok: false, error: "invalid_stock" };
  const low = p.lowStockThreshold === undefined ? 5 : intInRange(p.lowStockThreshold, 0, 100000);
  if (low === null) return { ok: false, error: "invalid_threshold" };
  const active = p.isActive === false ? 0 : 1;
  const categoryId = typeof p.categoryId === "string" && p.categoryId ? p.categoryId : null;

  const id = crypto.randomUUID();
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO products (id, name, description, category_id, price_pkr, image_url, is_active, stock_on_hand, low_stock_threshold)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)`
      ).bind(id, name, description, categoryId, price, image, active, stock, low),
      db.prepare(
        `INSERT INTO stock_adjustments (product_id, delta, reason, actor) SELECT ?1, ?2, 'initial_stock', ?3 WHERE ?2 > 0`
      ).bind(id, stock, admin.email),
      db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) VALUES (?1,'product_create',?2,?3)`)
        .bind(admin.email, id, `${name} @ Rs ${price}, stock ${stock}`),
    ]);
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mapError(e) };
  }
}

export type ProductPatch = {
  name?: unknown; description?: unknown; categoryId?: unknown; price?: unknown;
  imageUrl?: unknown; isActive?: unknown; lowStockThreshold?: unknown;
};

// Stock is never edited here: use adjustStock so every change is recorded.
export async function updateProduct(db: D1Database, admin: Admin, id: string, p: ProductPatch): Promise<Res> {
  const sets: string[] = [];
  const binds: unknown[] = [];
  const notes: string[] = [];
  const add = (col: string, v: unknown, note: string) => { binds.push(v); sets.push(`${col} = ?${binds.length}`); notes.push(note); };

  if (p.name !== undefined) { const v = cleanText(p.name, 200); if (!v) return { ok: false, error: "invalid_name" }; add("name", v, "name"); }
  if (p.description !== undefined) {
    if (p.description === null || p.description === "") add("description", null, "description");
    else { const v = cleanMultiline(p.description, 5000); if (!v) return { ok: false, error: "invalid_description" }; add("description", v, "description"); }
  }
  if (p.categoryId !== undefined) {
    if (p.categoryId !== null && typeof p.categoryId !== "string") return { ok: false, error: "invalid_category" };
    add("category_id", p.categoryId, "category");
  }
  let newPrice: number | null = null;
  if (p.price !== undefined) { newPrice = intInRange(p.price, 0, MAX_PRICE); if (newPrice === null) return { ok: false, error: "invalid_price" }; add("price_pkr", newPrice, "price"); }
  if (p.imageUrl !== undefined) {
    if (p.imageUrl === null || p.imageUrl === "") add("image_url", null, "image");
    else { const v = imageRef(p.imageUrl, httpsUrl); if (!v) return { ok: false, error: "invalid_image_url" }; add("image_url", v, "image"); }
  }
  if (p.isActive !== undefined) { if (typeof p.isActive !== "boolean") return { ok: false, error: "invalid_active" }; add("is_active", p.isActive ? 1 : 0, p.isActive ? "activated" : "deactivated"); }
  if (p.lowStockThreshold !== undefined) { const v = intInRange(p.lowStockThreshold, 0, 100000); if (v === null) return { ok: false, error: "invalid_threshold" }; add("low_stock_threshold", v, "low-stock threshold"); }
  if (sets.length === 0) return { ok: false, error: "nothing_to_update" };

  const old = await db.prepare("SELECT price_pkr FROM products WHERE id = ?1").bind(id).first<{ price_pkr: number }>();
  if (!old) return { ok: false, error: "not_found" };
  if (newPrice !== null && newPrice !== old.price_pkr) notes.push(`price ${old.price_pkr} -> ${newPrice}`);

  binds.push(id);
  try {
    const res = await db.batch([
      db.prepare(`UPDATE products SET ${sets.join(", ")}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?${binds.length}`).bind(...binds),
      db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) SELECT ?1,'product_update',?2,?3 WHERE changes() > 0`)
        .bind(admin.email, id, notes.join(", ")),
    ]);
    return (res[0].meta.changes ?? 0) === 0 ? { ok: false, error: "not_found" } : { ok: true };
  } catch (e) {
    return { ok: false, error: mapError(e) };
  }
}

export async function listProductsAdmin(db: D1Database) {
  const { results } = await db.prepare(
    `SELECT p.id, p.name, p.description, p.category_id, c.name AS category, p.image_url, p.price_pkr, p.stock_on_hand, p.stock_reserved,
            p.is_active, p.low_stock_threshold,
            (p.stock_on_hand - p.stock_reserved) <= p.low_stock_threshold AS low_stock
       FROM products p LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.created_at DESC LIMIT 500`
  ).all();
  return results;
}

// ---------------------------------------------------------------- categories
export async function createCategory(db: D1Database, admin: Admin, name: unknown, sortOrder: unknown = 0): Promise<Res<{ id: string }>> {
  const n = cleanText(name, 60);
  const so = intInRange(sortOrder, -1000, 1000);
  if (!n) return { ok: false, error: "invalid_name" };
  if (so === null) return { ok: false, error: "invalid_sort_order" };
  const id = crypto.randomUUID();
  try {
    await db.batch([
      db.prepare("INSERT INTO categories (id, name, sort_order) VALUES (?1,?2,?3)").bind(id, n, so),
      db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) VALUES (?1,'category_create',?2,?3)`).bind(admin.email, id, n),
    ]);
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mapError(e) };
  }
}

export async function updateCategory(db: D1Database, admin: Admin, id: string, p: { name?: unknown; sortOrder?: unknown }): Promise<Res> {
  const sets: string[] = []; const binds: unknown[] = [];
  if (p.name !== undefined) { const n = cleanText(p.name, 60); if (!n) return { ok: false, error: "invalid_name" }; binds.push(n); sets.push(`name = ?${binds.length}`); }
  if (p.sortOrder !== undefined) { const s = intInRange(p.sortOrder, -1000, 1000); if (s === null) return { ok: false, error: "invalid_sort_order" }; binds.push(s); sets.push(`sort_order = ?${binds.length}`); }
  if (!sets.length) return { ok: false, error: "nothing_to_update" };
  binds.push(id);
  try {
    const res = await db.batch([
      db.prepare(`UPDATE categories SET ${sets.join(", ")} WHERE id = ?${binds.length}`).bind(...binds),
      db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) SELECT ?1,'category_update',?2,?3 WHERE changes() > 0`)
        .bind(admin.email, id, JSON.stringify(p).slice(0, 200)),
    ]);
    return (res[0].meta.changes ?? 0) === 0 ? { ok: false, error: "not_found" } : { ok: true };
  } catch (e) {
    return { ok: false, error: mapError(e) };
  }
}

export async function listCategoriesAdmin(db: D1Database) {
  return (await db.prepare("SELECT id, name, sort_order FROM categories ORDER BY sort_order, name").all()).results;
}

// ------------------------------------------------------------ shipping zones
export type ZoneInput = { name?: unknown; fee?: unknown; freeOver?: unknown; estimate?: unknown; isActive?: unknown };

function zoneFields(p: ZoneInput, requireAll: boolean): { error: string } | { cols: string[]; vals: unknown[] } {
  const cols: string[] = []; const vals: unknown[] = [];
  if (p.name !== undefined || requireAll) { const n = cleanText(p.name, 80); if (!n) return { error: "invalid_name" }; cols.push("name"); vals.push(n); }
  if (p.fee !== undefined || requireAll) { const f = intInRange(p.fee, 0, 100000); if (f === null) return { error: "invalid_fee" }; cols.push("fee_pkr"); vals.push(f); }
  if (p.freeOver !== undefined) {
    if (p.freeOver === null) { cols.push("free_shipping_over_pkr"); vals.push(null); }
    else { const f = intInRange(p.freeOver, 1, MAX_PRICE); if (f === null) return { error: "invalid_free_over" }; cols.push("free_shipping_over_pkr"); vals.push(f); }
  }
  if (p.estimate !== undefined) {
    if (p.estimate === null || p.estimate === "") { cols.push("delivery_estimate"); vals.push(null); }
    else { const e = cleanText(p.estimate, 100); if (!e) return { error: "invalid_estimate" }; cols.push("delivery_estimate"); vals.push(e); }
  }
  if (p.isActive !== undefined) { if (typeof p.isActive !== "boolean") return { error: "invalid_active" }; cols.push("is_active"); vals.push(p.isActive ? 1 : 0); }
  return { cols, vals };
}

export async function createZone(db: D1Database, admin: Admin, p: ZoneInput): Promise<Res<{ id: string }>> {
  const f = zoneFields(p, true);
  if ("error" in f) return { ok: false, error: f.error };
  const id = crypto.randomUUID();
  const cols = ["id", ...f.cols]; const vals = [id, ...f.vals];
  try {
    await db.batch([
      db.prepare(`INSERT INTO shipping_zones (${cols.join(",")}) VALUES (${cols.map((_, i) => `?${i + 1}`).join(",")})`).bind(...vals),
      db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) VALUES (?1,'zone_create',?2,?3)`)
        .bind(admin.email, id, f.cols.map((c, i) => `${c}=${f.vals[i]}`).join(", ").slice(0, 200)),
    ]);
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mapError(e) };
  }
}

export async function updateZone(db: D1Database, admin: Admin, id: string, p: ZoneInput): Promise<Res> {
  const f = zoneFields(p, false);
  if ("error" in f) return { ok: false, error: f.error };
  if (!f.cols.length) return { ok: false, error: "nothing_to_update" };
  try {
    const res = await db.batch([
      db.prepare(`UPDATE shipping_zones SET ${f.cols.map((c, i) => `${c} = ?${i + 1}`).join(", ")} WHERE id = ?${f.cols.length + 1}`).bind(...f.vals, id),
      db.prepare(`INSERT INTO admin_audit_log (actor, action, target, detail) SELECT ?1,'zone_update',?2,?3 WHERE changes() > 0`)
        .bind(admin.email, id, f.cols.map((c, i) => `${c}=${f.vals[i]}`).join(", ").slice(0, 200)),
    ]);
    return (res[0].meta.changes ?? 0) === 0 ? { ok: false, error: "not_found" } : { ok: true };
  } catch (e) {
    return { ok: false, error: mapError(e) };
  }
}

export async function listZonesAdmin(db: D1Database) {
  return (await db.prepare("SELECT * FROM shipping_zones ORDER BY name").all()).results;
}
