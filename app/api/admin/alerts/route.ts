import { json } from "@/lib/server/context";
import { withAdmin } from "@/lib/server/routeAdmin";
import { alertsConfigured, sendTelegram } from "@/lib/server/notify";

// GET: are order alerts set up? (never reveals the secrets themselves)
export const GET = (req: Request) =>
  withAdmin(req, async (_a, env) => json({ ok: true, configured: alertsConfigured(env) }));

// POST: send a test message to the owner's phone.
export const POST = (req: Request) =>
  withAdmin(req, async (_a, env) => {
    const r = await sendTelegram(env, "Test from your Nayab Seeds shop. If you can read this, order alerts are working.");
    return json(r, r.ok ? 200 : r.error === "alerts_not_configured" ? 400 : 502);
  });
