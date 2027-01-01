// Order alerts to the owner's phone through a Telegram bot.
//
// Privacy: the alert carries only what the owner needs to know that an order
// arrived (order number, items, total, payment, city). Customer names, phone
// numbers and street addresses are never sent to Telegram; the owner opens the
// admin for those.
//
// An alert can never hurt an order: it runs after the order is saved, has a
// short timeout, and every failure is swallowed. The bot token is a secret set
// with `wrangler secret put`; it is never logged and never shown in the admin.

import type { D1Database } from "./d1";

export type NotifyEnv = { TELEGRAM_BOT_TOKEN?: string; TELEGRAM_CHAT_ID?: string };
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export const alertsConfigured = (env: NotifyEnv): boolean =>
  /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(env.TELEGRAM_BOT_TOKEN ?? "") && /^-?\d{3,}$/.test(env.TELEGRAM_CHAT_ID ?? "");

export type SendResult = { ok: true } | { ok: false; error: "alerts_not_configured" | "alert_refused" | "alert_unreachable" };

export async function sendTelegram(env: NotifyEnv, text: string, fetchImpl: Fetch = fetch): Promise<SendResult> {
  if (!alertsConfigured(env)) return { ok: false, error: "alerts_not_configured" };
  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: text.slice(0, 3500), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? { ok: true } : { ok: false, error: "alert_refused" };
  } catch {
    // The error text is never passed on: it could contain the request address, which holds the token.
    return { ok: false, error: "alert_unreachable" };
  }
}

export async function newOrderAlert(
  db: D1Database,
  env: NotifyEnv,
  orderNumber: string,
  adminUrl: string,
  fetchImpl: Fetch = fetch
): Promise<void> {
  try {
    if (!alertsConfigured(env)) return;
    const o = await db
      .prepare("SELECT id, total_pkr, payment_method, city FROM orders WHERE order_number = ?1")
      .bind(orderNumber)
      .first<{ id: string; total_pkr: number; payment_method: string; city: string }>();
    if (!o) return;
    const { results } = await db
      .prepare("SELECT product_name, quantity FROM order_items WHERE order_id = ?1 LIMIT 11")
      .bind(o.id)
      .all<{ product_name: string; quantity: number }>();
    const flat = (v: string, max: number) => v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
    const lines = [
      `New order ${orderNumber}`,
      `Rs ${o.total_pkr.toLocaleString("en-PK")} (${o.payment_method === "cod" ? "cash on delivery" : "bank transfer"})`,
      flat(o.city, 60),
      ...results.slice(0, 10).map((i) => `${i.quantity} x ${flat(i.product_name, 60)}`),
      ...(results.length > 10 ? ["and more items"] : []),
      "",
      `Confirm it in the admin: ${adminUrl}`,
    ];
    await sendTelegram(env, lines.join("\n"), fetchImpl);
  } catch {
    /* an alert problem must never reach the customer */
  }
}
