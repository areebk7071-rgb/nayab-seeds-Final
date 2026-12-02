// Cloudflare Turnstile server check. Fails closed: no secret configured or a
// failed check means the request is refused (unless explicitly in dev mode).
export async function verifyTurnstile(
  token: unknown,
  secret: string | undefined,
  ip: string | undefined,
  devBypass = false,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (!secret) return devBypass;
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  try {
    const body = new FormData();
    body.append("secret", secret);
    body.append("response", token);
    if (ip) body.append("remoteip", ip);
    const r = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
    });
    const j = (await r.json()) as { success?: boolean };
    return j.success === true;
  } catch {
    return false;
  }
}
