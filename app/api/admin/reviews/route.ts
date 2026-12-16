import { listReviewsAdmin } from "@/lib/server/reviews";
import { json } from "@/lib/server/context";
import { withAdmin } from "@/lib/server/routeAdmin";

export const GET = (req: Request) =>
  withAdmin(req, async (_a, env) => {
    const status = new URL(req.url).searchParams.get("status") ?? undefined;
    return json({ ok: true, reviews: await listReviewsAdmin(env.DB, status) });
  });
