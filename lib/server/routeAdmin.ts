import { requireAdmin, type Admin } from "./access";
import { getEnv, json, type AppEnv } from "./context";

export const statusFor = (error: string) =>
  error === "not_found" ? 404 : error === "duplicate_name" ? 409 : 400;

// Wraps an admin-only handler: 401 unless Cloudflare Access + the exact-email
// allowlist both pass.
export async function withAdmin(
  req: Request,
  fn: (admin: Admin, env: AppEnv) => Promise<Response>
): Promise<Response> {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  if (!admin) return json({ ok: false, error: "unauthorized" }, 401);
  return fn(admin, env);
}

export const readJson = async (req: Request) => (await req.json().catch(() => ({}))) as Record<string, unknown>;
