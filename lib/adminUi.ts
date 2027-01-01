// Small helpers shared by the admin screens. Display only: every rule is
// enforced again by the server and the database.
export const STATUS_LABEL: Record<string, string> = {
  pending_confirmation: "Waiting for confirmation",
  confirmed: "Confirmed",
  processing: "Being packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};
export const PAYMENT_LABEL: Record<string, string> = {
  unpaid: "Unpaid",
  awaiting_verification: "Payment being checked",
  paid: "Paid",
  refunded: "Refunded",
};
export const METHOD_LABEL: Record<string, string> = { cod: "Cash on delivery", bank_transfer: "Bank transfer" };

export const money = (n: number) => `Rs ${Number(n).toLocaleString("en-PK")}`;
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-PK", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" });

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export async function api<T = Record<string, unknown>>(
  path: string,
  init?: { method?: string; body?: unknown }
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method: init?.method ?? "GET",
      headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const data = (await res.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
    if (res.ok && data && data.ok !== false) return { ok: true, data: data as T };
    return { ok: false, status: res.status, error: data?.error ?? "failed" };
  } catch {
    return { ok: false, status: 0, error: "network" };
  }
}

const ERRORS: Record<string, string> = {
  unauthorized: "You are not signed in as an admin. Sign in again with your admin email.",
  network: "Could not reach the server. Check your connection and try again.",
  illegal_transition: "That status change is not allowed from the current status.",
  already_in_status: "It is already in that status.",
  conflict: "Someone else just changed this. Reload and try again.",
  illegal_payment_transition: "That payment change is not allowed right now.",
  duplicate_name: "That name is already used.",
  invalid_value: "One of the values is not allowed.",
  invalid_price: "Price must be a whole number of rupees.",
  invalid_name: "Please enter a name.",
  invalid_image_url: "The image link must start with https://",
  alerts_not_configured: "Order alerts are not set up yet. Follow the setup steps below the button.",
  alert_refused: "Telegram refused the message. Check the bot token and chat number, and press Start in your bot's chat.",
  alert_unreachable: "Could not reach Telegram. Try again in a minute.",
  image_empty: "That file is empty. Choose a photo.",
  image_too_large: "That photo is too big even after shrinking. Try a smaller one.",
  image_type: "Only JPG, PNG and WebP photos can be used.",
  images_not_set_up: "Photo storage is not switched on yet.",
  invalid_reference: "That category does not exist.",
  invalid_fee: "Delivery fee must be a whole number of rupees.",
  invalid_free_over: "Free-delivery amount must be a whole number above zero, or empty.",
  invalid_stock: "Stock must be a whole number.",
  invalid_threshold: "Low-stock number must be a whole number.",
  invalid_delta: "Enter a whole number that is not zero.",
  reason_required: "Please write a short reason.",
  below_reserved_or_zero: "That would take stock below zero or below what is reserved for open orders.",
  nothing_to_update: "Nothing to save.",
  not_found: "That item no longer exists.",
  invalid_code: "The code must be 3–30 letters, numbers, - or _.",
  invalid_kind: "Choose percent off or rupees off.",
  invalid_min_subtotal: "Minimum order must be a whole number of rupees.",
  invalid_max_uses: "Most times it can be used must be a whole number above zero.",
  invalid_expiry: "Choose a valid last day.",
  invalid_status: "That status is not allowed.",
};
export const explain = (code: string) => ERRORS[code] ?? `Something went wrong (${code}).`;
