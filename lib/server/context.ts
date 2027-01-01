import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { D1Database } from "./d1";
import type { AccessEnv } from "./access";
import type { R2Like } from "./images";
import type { NotifyEnv } from "./notify";

export type AppEnv = AccessEnv & NotifyEnv & {
  DB: D1Database;
  IMAGES?: R2Like; // R2 bucket for photos
  TURNSTILE_SECRET?: string;
  ENVIRONMENT?: string; // "development" only on a developer machine
};

export function getEnv(): AppEnv {
  return getCloudflareContext().env as unknown as AppEnv;
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export const clientIp = (req: Request) => req.headers.get("cf-connecting-ip") ?? "unknown";

// Runs work after the reply has gone out (the customer is not kept waiting).
export function runInBackground(work: Promise<unknown>): void {
  try {
    getCloudflareContext().ctx.waitUntil(work);
  } catch {
    work.catch(() => {});
  }
}
