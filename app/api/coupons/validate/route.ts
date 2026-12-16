import { checkCoupon } from "@/lib/server/coupons";
import { allow, hashIp } from "@/lib/server/ratelimit";
import { clientIp, getEnv, json } from "@/lib/server/context";

// Tells the checkout page what a code would take off. The subtotal is worked
// out here from live prices, never taken from the browser.
export async function POST(req: Request) {
  const env = getEnv();
  let body: { code?: unknown; items?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "invalid_json" }, 400);
  }
  if (!(await allow(env.DB, `coupon-ip:${await hashIp(clientIp(req))}`, 20, 3600)))
    return json({ ok: false, error: "rate_limited" }, 429);

  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30)
    return json({ ok: false, error: "invalid_items" }, 400);
  const wanted = new Map<string, number>();
  for (const it of body.items) {
    const id = (it as { productId?: unknown })?.productId;
    const qty = (it as { quantity?: unknown })?.quantity;
    if (typeof id !== "string" || !id || id.length > 64 || typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 50)
      return json({ ok: false, error: "invalid_items" }, 400);
    wanted.set(id, (wanted.get(id) ?? 0) + qty);
  }
  const ids = [...wanted.keys()];
  const { results } = await env.DB
    .prepare(`SELECT id, price_pkr FROM products WHERE is_active = 1 AND id IN (${ids.map((_, i) => `?${i + 1}`).join(",")})`)
    .bind(...ids)
    .all<{ id: string; price_pkr: number }>();
  let subtotal = 0;
  for (const r of results) subtotal += r.price_pkr * (wanted.get(r.id) ?? 0);

  const r = await checkCoupon(env.DB, body.code, subtotal);
  return json(r, r.ok ? 200 : 400);
}
