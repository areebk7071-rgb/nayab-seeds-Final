import { getOrder } from "@/lib/server/admin";
import { json } from "@/lib/server/context";
import { withAdmin } from "@/lib/server/routeAdmin";

export const GET = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  withAdmin(req, async (_a, env) => {
    const { id } = await params;
    const d = await getOrder(env.DB, id);
    return d ? json({ ok: true, ...d }) : json({ ok: false, error: "not_found" }, 404);
  });
