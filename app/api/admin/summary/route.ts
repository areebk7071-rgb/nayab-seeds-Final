import { dashboardSummary } from "@/lib/server/admin";
import { json } from "@/lib/server/context";
import { withAdmin } from "@/lib/server/routeAdmin";

export const GET = (req: Request) =>
  withAdmin(req, async (_a, env) => json({ ok: true, ...(await dashboardSummary(env.DB)) }));
