import { requireAdmin } from "@/lib/server/access";
import { adjustStock } from "@/lib/server/admin";
import { getEnv, json } from "@/lib/server/context";

export async function POST(req: Request) {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  if (!admin) return json({ ok: false, error: "unauthorized" }, 401);
  const body = (await req.json().catch(() => ({}))) as { productId?: unknown; delta?: unknown; reason?: unknown };
  if (typeof body.productId !== "string") return json({ ok: false, error: "invalid_product" }, 400);
  const r = await adjustStock(env.DB, admin, body.productId, body.delta, body.reason);
  return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400);
}
