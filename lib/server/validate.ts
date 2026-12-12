export type Fail = { ok: false; error: string };
export const fail = (error: string): Fail => ({ ok: false, error });

export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return t.length === 0 || t.length > max ? null : t;
}

// Pakistani mobile numbers: 03XXXXXXXXX, 923XXXXXXXXX or +923XXXXXXXXX.
export function normalizePhone(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let d = v.replace(/[\s\-()]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("92") && d.length === 12) d = "0" + d.slice(2);
  return /^03\d{9}$/.test(d) ? d : null;
}

export function validEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : null;
}

// Like cleanText but keeps line breaks and tabs (for descriptions).
export function cleanMultiline(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim();
  return t.length === 0 || t.length > max ? null : t;
}

export function intInRange(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

// Image links must be plain https URLs (blocks javascript:, data:, http:).
export function httpsUrl(v: unknown, max = 500): string | null {
  if (typeof v !== "string" || v.length > max) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}
