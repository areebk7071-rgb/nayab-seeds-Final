import { json } from "@/lib/server/context";
import { withAdmin } from "@/lib/server/routeAdmin";
import { MAX_IMAGE_BYTES, saveImage } from "@/lib/server/images";

// Body is the raw image file. Only the signed-in owner may upload.
export const POST = (req: Request) =>
  withAdmin(req, async (admin, env) => {
    if (!env.IMAGES) return json({ ok: false, error: "images_not_set_up" }, 503);
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > MAX_IMAGE_BYTES) return json({ ok: false, error: "image_too_large" }, 413);
    const bytes = new Uint8Array(await req.arrayBuffer());
    const r = await saveImage(env.IMAGES, bytes);
    if (!r.ok) return json(r, r.error === "image_too_large" ? 413 : 400);
    await env.DB.prepare(
      "INSERT INTO admin_audit_log (actor, action, target, detail) VALUES (?1,'image_upload',?2,?3)"
    ).bind(admin.email, r.url, `${bytes.length} bytes`).run();
    return json(r);
  });
