import type { D1Database } from "./d1";

// Fixed-window limiter stored in D1. Returns true when the call is allowed.
export async function allow(
  db: D1Database,
  bucket: string,
  limit: number,
  windowSeconds: number,
  nowMs = Date.now()
): Promise<boolean> {
  const window = Math.floor(nowMs / 1000 / windowSeconds);
  const key = `${bucket}:${window}`;
  await db
    .prepare(
      `INSERT INTO rate_limits (bucket, count, window_start) VALUES (?1, 1, ?2)
       ON CONFLICT(bucket) DO UPDATE SET count = count + 1`
    )
    .bind(key, window)
    .run();
  const row = await db
    .prepare("SELECT count FROM rate_limits WHERE bucket = ?1")
    .bind(key)
    .first<{ count: number }>();
  // Opportunistic cleanup of old windows.
  if (Math.random() < 0.02) {
    await db.prepare("DELETE FROM rate_limits WHERE window_start < ?1").bind(window - 2).run();
  }
  return (row?.count ?? 0) <= limit;
}

export async function hashIp(ip: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return [...new Uint8Array(buf)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
