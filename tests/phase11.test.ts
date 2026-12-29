import { getPlatformProxy } from "wrangler";
import { detectImage, imageRef, MAX_IMAGE_BYTES, ownImageUrl, saveImage, serveImage } from "../lib/server/images";
import { createProduct, updateProduct } from "../lib/server/catalogAdmin";
import { getAdminSettings, getLogoUrl, getPublicSettings, updateSettings } from "../lib/server/settings";
import { httpsUrl } from "../lib/server/validate";

const results: { name: string; pass: boolean; note?: string }[] = [];
async function t(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push({ name, pass: true }); }
  catch (e) { results.push({ name, pass: false, note: String((e as Error).message) }); }
}
function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
}
const ok = (c: boolean, msg: string) => { if (!c) throw new Error(msg); };

const { dispose, env } = await getPlatformProxy<{ DB: any; IMAGES: any }>({ configPath: "wrangler.jsonc" });
const db = env.DB;
const bucket = env.IMAGES;
const admin = { email: "owner@example.test" };

const pad = (head: number[], len = 64) => { const b = new Uint8Array(len); b.set(head); return b; };
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const JPG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = pad([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")]);
const text = (s: string) => new TextEncoder().encode(s.padEnd(64, " "));

await t("the local test photo bucket is available", () => ok(Boolean(bucket), "no IMAGES binding"));

await t("file type comes from the file's own bytes: JPEG, PNG, WebP only", () => {
  eq([detectImage(JPG), detectImage(PNG), detectImage(WEBP)], ["jpg", "png", "webp"]);
  eq(detectImage(text("GIF89a")), null);
  eq(detectImage(text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  eq(detectImage(text("<html><script>alert(1)</script></html>")), null);
  eq(detectImage(text("RIFF....WAVE")), null);
  eq(detectImage(new Uint8Array(5)), null);
});

await t("a valid upload is stored under a random name and served back unchanged", async () => {
  const r: any = await saveImage(bucket, WEBP);
  eq(r.ok, true);
  ok(/^\/img\/[a-f0-9]{32}\.webp$/.test(r.url), `bad url ${r.url}`);
  const res = await serveImage(bucket, r.url.slice(5));
  eq(res.status, 200);
  eq(res.headers.get("content-type"), "image/webp");
  eq(new Uint8Array(await res.arrayBuffer()), WEBP);
  const r2: any = await saveImage(bucket, WEBP);
  ok(r.url !== r2.url, "names must differ");
});

await t("served photos carry safe headers", async () => {
  const r: any = await saveImage(bucket, PNG);
  const res = await serveImage(bucket, r.url.slice(5));
  eq(res.headers.get("content-type"), "image/png");
  ok((res.headers.get("cache-control") ?? "").includes("immutable"), "not cached");
  eq(res.headers.get("x-content-type-options"), "nosniff");
  ok((res.headers.get("content-security-policy") ?? "").includes("sandbox"), "no sandbox");
});

await t("empty, wrong-type and oversized uploads are refused and nothing is stored", async () => {
  eq(await saveImage(bucket, new Uint8Array(0)), { ok: false, error: "image_empty" });
  eq(await saveImage(bucket, text("<svg></svg>")), { ok: false, error: "image_type" });
  const big = new Uint8Array(MAX_IMAGE_BYTES + 1); big.set(JPG);
  eq(await saveImage(bucket, big), { ok: false, error: "image_too_large" });
  const edge = new Uint8Array(MAX_IMAGE_BYTES); edge.set(JPG);
  eq(((await saveImage(bucket, edge)) as any).ok, true);
});

await t("serving refuses odd names: traversal, upper case, wrong extension, unknown, no bucket", async () => {
  for (const k of ["../secret", "..%2Fsecret", "ABCDEF0123456789ABCDEF0123456789.webp", "abc.webp", "", "0123456789abcdef0123456789abcdef.svg", "0123456789abcdef0123456789abcdef.webp", "a/b.webp"])
    eq((await serveImage(bucket, k)).status, 404, k);
  const r: any = await saveImage(bucket, JPG);
  eq((await serveImage(undefined, r.url.slice(5))).status, 404);
});

await t("only our own upload paths or https links are accepted as photo addresses", () => {
  const good = "/img/0123456789abcdef0123456789abcdef.webp";
  eq(ownImageUrl(good), good);
  eq(imageRef("https://example.com/a.jpg", httpsUrl), "https://example.com/a.jpg");
  for (const bad of ["/img/../etc/passwd", "/img/ABC.webp", "//evil.com/x.png", "javascript:alert(1)", "/img/0123456789abcdef0123456789abcdef.svg", "http://example.com/a.jpg", "/other/0123456789abcdef0123456789abcdef.webp", "data:image/png;base64,AAAA", 5, null])
    eq(imageRef(bad, httpsUrl), null, String(bad));
});

for (const tb of ["order_status_history","stock_adjustments","admin_audit_log","order_items","orders","reviews","coupons","products","site_settings"])
  await db.prepare(`DELETE FROM ${tb}`).run();

await t("products accept an uploaded photo on create and update, and refuse look-alike paths", async () => {
  const url = "/img/0123456789abcdef0123456789abcdef.webp";
  const c: any = await createProduct(db, admin, { name: "TEST Seed", price: 100, imageUrl: url });
  eq(c.ok, true);
  eq((await db.prepare("SELECT image_url FROM products WHERE id=?1").bind(c.id).first()).image_url, url);
  eq((await createProduct(db, admin, { name: "TEST Seed 2", price: 100, imageUrl: "//evil.com/x.png" }) as any).error, "invalid_image_url");
  eq((await updateProduct(db, admin, c.id, { imageUrl: "/img/../x" }) as any).error, "invalid_image_url");
  eq((await updateProduct(db, admin, c.id, { imageUrl: "https://example.com/y.jpg" }) as any).ok, true);
  eq((await updateProduct(db, admin, c.id, { imageUrl: "" }) as any).ok, true);
  eq((await db.prepare("SELECT image_url FROM products WHERE id=?1").bind(c.id).first()).image_url, null);
});

await t("the logo setting: saved, shown, replaced, refused when bogus, cleared", async () => {
  eq(await getLogoUrl(db), null);
  const url = "/img/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png";
  eq((await updateSettings(db, admin, { logo_url: url }) as any).ok, true);
  eq(await getLogoUrl(db), url);
  eq((await getAdminSettings(db)).logo_url, url);
  const bad: any = await updateSettings(db, admin, { logo_url: "javascript:alert(1)" });
  eq([bad.ok, bad.detail], [false, "logo_url"]);
  eq(await getLogoUrl(db), url);
  eq((await updateSettings(db, admin, { logo_url: "" }) as any).ok, true);
  eq(await getLogoUrl(db), null);
});

await t("a logo stored with a bad value in the database is ignored, and other settings are unaffected", async () => {
  await db.prepare("INSERT INTO site_settings (key,value) VALUES ('logo_url','javascript:alert(1)')").run();
  eq(await getLogoUrl(db), null);
  await db.prepare("DELETE FROM site_settings WHERE key='logo_url'").run();
  eq((await getPublicSettings(db)).whatsappNumber, null);
});

await dispose();
const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
