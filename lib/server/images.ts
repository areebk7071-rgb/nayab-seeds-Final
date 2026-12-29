// Photo storage on Cloudflare R2. The shop serves the photos itself from
// /img/<key>, so the bucket is never public.
//
// Safety rules: only WebP, JPEG and PNG are accepted (never SVG or HTML, which
// can carry scripts); the type is decided from the file's own first bytes, not
// from what the browser claims; size is capped; names are random.

export type R2Like = {
  put(key: string, value: ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream | null; arrayBuffer(): Promise<ArrayBuffer>; httpEtag?: string } | null>;
  delete(key: string): Promise<void>;
};

export const MAX_IMAGE_BYTES = 1_500_000;
const TYPES = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" } as const;
type Ext = keyof typeof TYPES;

const KEY = /^[a-f0-9]{32}\.(webp|jpg|png)$/;
const OWN_URL = /^\/img\/([a-f0-9]{32}\.(webp|jpg|png))$/;

export function detectImage(b: Uint8Array): Ext | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  const tag = (o: number, s: string) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (tag(0, "RIFF") && tag(8, "WEBP")) return "webp";
  return null;
}

export async function saveImage(
  bucket: R2Like,
  bytes: Uint8Array
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (bytes.length === 0) return { ok: false, error: "image_empty" };
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, error: "image_too_large" };
  const ext = detectImage(bytes);
  if (!ext) return { ok: false, error: "image_type" };
  const key = `${crypto.randomUUID().replace(/-/g, "")}.${ext}`;
  await bucket.put(key, bytes, { httpMetadata: { contentType: TYPES[ext] } });
  return { ok: true, url: `/img/${key}` };
}

// A photo address we accept in the database: one of our own uploads, or a
// plain https link. Anything else (other relative paths, javascript:, //host)
// is refused.
export function ownImageUrl(v: unknown): string | null {
  return typeof v === "string" && OWN_URL.test(v) ? v : null;
}
export function imageRef(v: unknown, httpsCheck: (v: unknown) => string | null): string | null {
  return ownImageUrl(v) ?? httpsCheck(v);
}

export async function serveImage(bucket: R2Like | undefined, key: string): Promise<Response> {
  const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!bucket || !KEY.test(key)) return notFound();
  const obj = await bucket.get(key);
  if (!obj) return notFound();
  const ext = key.split(".")[1] as Ext;
  return new Response(obj.body, {
    headers: {
      "content-type": TYPES[ext],
      // The name is random and a new photo always gets a new name, so a copy may be kept forever.
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
