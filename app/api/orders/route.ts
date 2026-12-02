import { createOrder } from "@/lib/server/orders";
import { allow, hashIp } from "@/lib/server/ratelimit";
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
  const ip = clientIp(req);
  if (!(await allow(env.DB, `order-ip:${await hashIp(ip)}`, 10, 3600)))
    return json({ ok: false, error: "rate_limited" }, 429);
  if (!(await verifyTurnstile(body.turnstileToken, env.TURNSTILE_SECRET, ip, env.ENVIRONMENT === "development")))
    return json({ ok: false, error: "bot_check_failed" }, 403);

  const result = await createOrder(env.DB, body as never);
  return json(result, result.ok ? 200 : 400);
}
