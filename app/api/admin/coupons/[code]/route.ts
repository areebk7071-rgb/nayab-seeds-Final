import { setCouponActive } from "@/lib/server/coupons";
import { json } from "@/lib/server/context";
import { readJson, statusFor, withAdmin } from "@/lib/server/routeAdmin";

export const PATCH = (req: Request, ctx: { params: Promise<{ code: string }> }) =>
  withAdmin(req, async (admin, env) => {
    const { code } = await ctx.params;
    const r = await setCouponActive(env.DB, admin, code, (await readJson(req)).isActive);
    return json(r, r.ok ? 200 : statusFor(r.error));
  });
