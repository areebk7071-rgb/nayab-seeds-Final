import { moderateReview } from "@/lib/server/reviews";
import { json } from "@/lib/server/context";
import { readJson, statusFor, withAdmin } from "@/lib/server/routeAdmin";

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  withAdmin(req, async (admin, env) => {
    const { id } = await ctx.params;
    const r = await moderateReview(env.DB, admin, id, (await readJson(req)).status);
    return json(r, r.ok ? 200 : statusFor(r.error));
  });
