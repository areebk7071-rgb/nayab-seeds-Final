import { submitReview } from "@/lib/server/reviews";
import { hashIp } from "@/lib/server/ratelimit";
import { verifyTurnstile } from "@/lib/server/turnstile";
import { clientIp, getEnv, json } from "@/lib/server/context";

export async function POST(req: Request) {
  const env = getEnv();
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "invalid_json" }, 400);
  }
  // Hidden field only bots fill in: pretend it worked, store nothing.
  if (typeof body.website === "string" && body.website !== "") return json({ ok: true, duplicate: false });

  const ip = clientIp(req);
  if (!(await verifyTurnstile(body.turnstileToken, env.TURNSTILE_SECRET, ip, env.ENVIRONMENT === "development")))
    return json({ ok: false, error: "bot_check_failed" }, 403);

  const r = await submitReview(env.DB, body as never, await hashIp(ip));
  return json(r, r.ok ? 200 : r.error === "rate_limited" ? 429 : 400);
}
