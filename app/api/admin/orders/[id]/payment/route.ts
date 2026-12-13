import { setPaymentStatus } from "@/lib/server/admin";
import { json } from "@/lib/server/context";
import { readJson, withAdmin } from "@/lib/server/routeAdmin";

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  withAdmin(req, async (admin, env) => {
    const { id } = await params;
    const b = await readJson(req);
    const r = await setPaymentStatus(env.DB, admin, id, b.paymentStatus);
    return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : r.error === "conflict" ? 409 : 400);
  });
