import type { D1Database } from "./d1";
import type { Admin } from "./access";
import { cleanMultiline, cleanText, httpsUrl, validEmail } from "./validate";
import { imageRef } from "./images";

// Shop details the owner edits without a redeploy. Only these keys exist.
// Everything in here is shown to customers, so nothing secret belongs here
// (the Turnstile SECRET is a Worker secret, never stored in the database).
export const SETTING_KEYS = [
  "turnstile_site_key",
  "whatsapp_number",
  "bank_name",
  "bank_account_title",
  "bank_account_number",
  "bank_instructions",
  "business_email",
  "business_address",
  "return_policy",
  "logo_url",
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

// A value like "[BANK_NAME]" is a placeholder, not real business information.
const real = (v: string | undefined) => (v && !/^\s*\[.*\]\s*$/.test(v) ? v.trim() : null);

async function readAll(db: D1Database): Promise<Partial<Record<SettingKey, string>>> {
  const { results } = await db.prepare("SELECT key, value FROM site_settings").all<{ key: string; value: string }>();
  const out: Partial<Record<SettingKey, string>> = {};
  for (const r of results) if ((SETTING_KEYS as readonly string[]).includes(r.key)) out[r.key as SettingKey] = r.value;
  return out;
}

export type PublicSettings = {
  turnstileSiteKey: string | null;
  whatsappNumber: string | null;
  // Bank transfer is offered only when all three core details are real.
  bank: { name: string; accountTitle: string; accountNumber: string; instructions: string | null } | null;
};

export async function getPublicSettings(db: D1Database): Promise<PublicSettings> {
  const s = await readAll(db);
  const name = real(s.bank_name), title = real(s.bank_account_title), num = real(s.bank_account_number);
  const wa = real(s.whatsapp_number);
  return {
    turnstileSiteKey: real(s.turnstile_site_key),
    whatsappNumber: wa && /^\d{8,15}$/.test(wa) ? wa : null,
    bank: name && title && num ? { name, accountTitle: title, accountNumber: num, instructions: real(s.bank_instructions) } : null,
  };
}

// Details shown on the policy and contact pages. Placeholder values such as
// "[BUSINESS_EMAIL]" count as not filled in.
export type ShopInfo = { whatsappNumber: string | null; businessEmail: string | null; businessAddress: string | null; returnPolicy: string | null };
export async function getShopInfo(db: D1Database): Promise<ShopInfo> {
  const s = await readAll(db);
  const wa = real(s.whatsapp_number);
  return {
    whatsappNumber: wa && /^\d{8,15}$/.test(wa) ? wa : null,
    businessEmail: real(s.business_email),
    businessAddress: real(s.business_address),
    returnPolicy: real(s.return_policy),
  };
}

// Raw values for the admin form (placeholders included), so the owner can see
// exactly what is saved.
export async function getAdminSettings(db: D1Database): Promise<Record<SettingKey, string>> {
  const s = await readAll(db);
  const out = {} as Record<SettingKey, string>;
  for (const k of SETTING_KEYS) out[k] = s[k] ?? "";
  return out;
}

function clean(key: SettingKey, v: string): string | null {
  switch (key) {
    case "turnstile_site_key": return /^[A-Za-z0-9_-]{8,100}$/.test(v) ? v : null;
    case "whatsapp_number": return /^\d{8,15}$/.test(v) ? v : null;
    case "bank_instructions": return cleanMultiline(v, 500);
    case "business_email": return validEmail(v);
    case "business_address": return cleanMultiline(v, 300);
    case "return_policy": return cleanMultiline(v, 3000);
    case "logo_url": return imageRef(v, httpsUrl);
    default: return cleanText(v, 100);
  }
}

// An empty string clears a setting. Unknown keys are refused.
export async function updateSettings(
  db: D1Database,
  admin: Admin,
  patch: Record<string, unknown>
): Promise<{ ok: true; changed: string[] } | { ok: false; error: string; detail?: string }> {
  const entries = Object.entries(patch);
  if (entries.length === 0) return { ok: false, error: "nothing_to_update" };
  const stmts = [];
  const changed: string[] = [];
  for (const [k, raw] of entries) {
    if (!(SETTING_KEYS as readonly string[]).includes(k)) return { ok: false, error: "unknown_setting", detail: k };
    if (typeof raw !== "string") return { ok: false, error: "invalid_value", detail: k };
    const key = k as SettingKey;
    if (raw.trim() === "") {
      stmts.push(db.prepare("DELETE FROM site_settings WHERE key = ?1").bind(key));
    } else {
      const v = clean(key, raw.trim());
      if (v === null) return { ok: false, error: "invalid_value", detail: k };
      stmts.push(
        db.prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, v)
      );
    }
    changed.push(key);
  }
  stmts.push(
    db.prepare("INSERT INTO admin_audit_log (actor, action, target, detail) VALUES (?1,'settings_update','site_settings',?2)").bind(admin.email, changed.join(", "))
  );
  await db.batch(stmts);
  return { ok: true, changed };
}

// The logo shown in the header: the owner's upload (or https link) if one is
// set, otherwise null and the page falls back to the built-in logo file.
export async function getLogoUrl(db: D1Database): Promise<string | null> {
  const r = await db.prepare("SELECT value FROM site_settings WHERE key = 'logo_url'").first<{ value: string }>();
  return r ? imageRef(r.value, httpsUrl) : null;
}
