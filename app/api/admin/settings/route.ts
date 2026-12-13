import { getPublicSettings, updateSettings } from "@/lib/server/settings";
import { json } from "@/lib/server/context";
import { readJson, statusFor, withAdmin } from "@/lib/server/routeAdmin";

export const GET = (req: Request) =>
  withAdmin(req, async (_a, env) => json({ ok: true, settings: await getPublicSettings(env.DB) }));

export const PATCH = (req: Request) =>
  withAdmin(req, async (admin, env) => {
    const r = await updateSettings(env.DB, admin, await readJson(req));
    return json(r, r.ok ? 200 : statusFor(r.error));
  });
