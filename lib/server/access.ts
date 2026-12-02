import { createRemoteJWKSet, jwtVerify } from "jose";

export type AccessEnv = {
  CF_ACCESS_TEAM_DOMAIN?: string; // e.g. https://yourteam.cloudflareaccess.com
  CF_ACCESS_AUD?: string;
  ADMIN_EMAILS?: string; // comma-separated exact addresses
};

export type Admin = { email: string };

type Keys = Parameters<typeof jwtVerify>[1];
const cache = new Map<string, Keys>();

// Verifies the signed token Cloudflare Access adds to every request that
// passes its login. The browser cannot forge it. Even when the Access policy
// is wrong, the exact-email allowlist below is checked again here.
// `keys` can be injected for tests.
export async function requireAdmin(
  request: Request,
  env: AccessEnv,
  keys?: Keys
): Promise<Admin | null> {
  const team = env.CF_ACCESS_TEAM_DOMAIN?.replace(/\/$/, "");
  const aud = env.CF_ACCESS_AUD;
  const allowed = (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!team || !aud || allowed.length === 0) return null; // not configured: closed

  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return null;

  let k = keys ?? cache.get(team);
  if (!k) {
    k = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`));
    cache.set(team, k);
  }
  try {
    const { payload } = await jwtVerify(token, k as never, {
      issuer: team,
      audience: aud,
      algorithms: ["RS256"],
    });
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    if (!email || !allowed.includes(email)) return null;
    return { email };
  } catch {
    return null;
  }
}
