import { createCoupon, listCouponsAdmin } from "@/lib/server/coupons";
import { json } from "@/lib/server/context";
import { readJson, statusFor, withAdmin } from "@/lib/server/routeAdmin";

export const GET = (req: Request) =>
  withAdmin(req, async (_a, env) => json({ ok: true, coupons: await listCouponsAdmin(env.DB) }));

export const POST = (req: Request) =>
  withAdmin(req, async (admin, env) => {
    const r = await createCoupon(env.DB, admin, await readJson(req));
    return json(r, r.ok ? 200 : statusFor(r.error));
  });
