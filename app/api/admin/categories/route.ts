import { createCategory, listCategoriesAdmin } from "@/lib/server/catalogAdmin";
import { json } from "@/lib/server/context";
import { readJson, statusFor, withAdmin } from "@/lib/server/routeAdmin";

export const GET = (req: Request) =>
  withAdmin(req, async (_a, env) => json({ ok: true, categories: await listCategoriesAdmin(env.DB) }));

export const POST = (req: Request) =>
  withAdmin(req, async (admin, env) => {
    const b = await readJson(req);
    const r = await createCategory(env.DB, admin, b.name, b.sortOrder);
    return json(r, r.ok ? 201 : statusFor(r.error));
  });
