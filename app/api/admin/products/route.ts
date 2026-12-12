import { createProduct, listProductsAdmin } from "@/lib/server/catalogAdmin";
import { json } from "@/lib/server/context";
import { readJson, statusFor, withAdmin } from "@/lib/server/routeAdmin";

export const GET = (req: Request) =>
  withAdmin(req, async (_a, env) => json({ ok: true, products: await listProductsAdmin(env.DB) }));

export const POST = (req: Request) =>
  withAdmin(req, async (admin, env) => {
    const r = await createProduct(env.DB, admin, (await readJson(req)) as never);
    return json(r, r.ok ? 201 : statusFor(r.error));
  });
