import { requireAdmin } from "@/lib/server/access";
import { setOrderStatus } from "@/lib/server/admin";
import { getEnv, json } from "@/lib/server/context";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  if (!admin) return json({ ok: false, error: "unauthorized" }, 401);
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { status?: unknown; note?: unknown };
  const r = await setOrderStatus(env.DB, admin, id, body.status, body.note);
  return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : r.error === "conflict" ? 409 : 400);
}
