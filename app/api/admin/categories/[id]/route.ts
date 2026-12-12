import { updateCategory } from "@/lib/server/catalogAdmin";
import { json } from "@/lib/server/context";
import { readJson, statusFor, withAdmin } from "@/lib/server/routeAdmin";

export const PATCH = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  withAdmin(req, async (admin, env) => {
    const { id } = await params;
    const r = await updateCategory(env.DB, admin, id, (await readJson(req)) as never);
    return json(r, r.ok ? 200 : statusFor(r.error));
  });
