import type { D1Database } from "./d1";

export type CatalogProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  category: string | null;
  available: number; // on hand minus units reserved by pending orders
  inStock: boolean;
};

type Row = {
  id: string; name: string; description: string | null; price_pkr: number;
  image_url: string | null; category: string | null; available: number;
};
const toProduct = (r: Row): CatalogProduct => ({
  id: r.id, name: r.name, description: r.description, price: r.price_pkr,
  imageUrl: r.image_url, category: r.category, available: r.available, inStock: r.available > 0,
});

const SELECT = `SELECT p.id, p.name, p.description, p.price_pkr, p.image_url, c.name AS category,
                       MAX(p.stock_on_hand - p.stock_reserved, 0) AS available
                  FROM products p LEFT JOIN categories c ON c.id = p.category_id
                 WHERE p.is_active = 1`;

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (m) => "\\" + m);

export async function listCatalog(db: D1Database, opts: { category?: string; q?: string } = {}) {
  let sql = SELECT;
  const binds: unknown[] = [];
  if (opts.category) { binds.push(opts.category.slice(0, 80)); sql += ` AND c.name = ?${binds.length}`; }
  if (opts.q) {
    binds.push(`%${likeEscape(opts.q.trim().slice(0, 80))}%`);
    sql += ` AND (p.name LIKE ?${binds.length} ESCAPE '\\' OR p.description LIKE ?${binds.length} ESCAPE '\\')`;
  }
  sql += " ORDER BY p.created_at DESC, p.name LIMIT 200";
  const { results } = await db.prepare(sql).bind(...binds).all<Row>();
  return results.map(toProduct);
}

export async function getCatalogProduct(db: D1Database, id: string) {
  const r = await db.prepare(`${SELECT} AND p.id = ?1`).bind(id.slice(0, 64)).first<Row>();
  return r ? toProduct(r) : null;
}

export async function listCatalogCategories(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT c.name, COUNT(p.id) AS count FROM categories c
         JOIN products p ON p.category_id = c.id AND p.is_active = 1
        GROUP BY c.id ORDER BY c.sort_order, c.name`
    )
    .all<{ name: string; count: number }>();
  return results;
}

export async function listCatalogZones(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT id, name, fee_pkr, free_shipping_over_pkr, delivery_estimate
         FROM shipping_zones WHERE is_active = 1 ORDER BY name`
    )
    .all<{ id: string; name: string; fee_pkr: number; free_shipping_over_pkr: number | null; delivery_estimate: string | null }>();
  return results.map((z) => ({
    id: z.id, name: z.name, fee: z.fee_pkr, freeOver: z.free_shipping_over_pkr, estimate: z.delivery_estimate,
  }));
}
