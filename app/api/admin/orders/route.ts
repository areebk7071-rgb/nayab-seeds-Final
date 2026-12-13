import { requireAdmin } from "@/lib/server/access";
import { listOrders } from "@/lib/server/admin";
import { getEnv, json } from "@/lib/server/context";

export async function GET(req: Request) {
  const env = getEnv();
  if (!(await requireAdmin(req, env))) return json({ ok: false, error: "unauthorized" }, 401);
  const u = new URL(req.url);
  const orders = await listOrders(env.DB, u.searchParams.get("status") ?? undefined,
    Number(u.searchParams.get("limit") ?? 50), Number(u.searchParams.get("offset") ?? 0), u.searchParams.get("q") ?? undefined);
  return json({ ok: true, orders });
}
