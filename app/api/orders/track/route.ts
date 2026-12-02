import { trackOrder } from "@/lib/server/orders";
import { hashIp } from "@/lib/server/ratelimit";
import { clientIp, getEnv, json } from "@/lib/server/context";

export async function POST(req: Request) {
  const env = getEnv();
  let body: { orderNumber?: unknown; phone?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  const r = await trackOrder(env.DB, body.orderNumber, body.phone, await hashIp(clientIp(req)));
  return json(r, r.ok ? 200 : r.error === "rate_limited" ? 429 : r.error === "invalid" ? 400 : 404);
}
