"use client";

import { useRef, useState } from "react";
import { explain } from "@/lib/adminUi";
import { btnPlain } from "@/components/admin/ui";

// Shrinks the chosen photo in the browser (so a big phone photo never reaches
// the shop), then uploads it. The server checks the file again regardless.
async function shrink(file: File, maxSide: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const toBlob = (type: string, q?: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  const webp = await toBlob("image/webp", 0.85);
  if (webp && webp.type === "image/webp") return webp;
  const jpg = await toBlob("image/jpeg", 0.88);
  if (jpg) return jpg;
  throw new Error("encode");
}

export default function ImageUpload({
  value,
  onChange,
  maxSide = 1000,
  label = "Photo",
}: {
  value: string;
  onChange: (url: string) => void;
  maxSide?: number;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setErr(null);
    setBusy(true);
    try {
      const blob = await shrink(file, maxSide);
      const res = await fetch("/api/admin/images", { method: "POST", headers: { "content-type": blob.type }, body: blob });
      const data = (await res.json().catch(() => null)) as { ok: boolean; url?: string; error?: string } | null;
      if (res.ok && data?.ok && data.url) onChange(data.url);
      else setErr(explain(data?.error ?? "failed"));
    } catch {
      setErr("That file could not be read as a photo. Try a JPG, PNG or WebP.");
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  }

  return (
    <div>
      <span className="block text-sm text-soil/70 mb-1">{label}</span>
      <div className="flex items-center gap-3">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded border border-soil/15 bg-white/60">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="h-full w-full object-contain" />
          ) : (
            <span className="px-1 text-center text-xs text-soil/70">No photo</span>
          )}
        </div>
        <div className="space-y-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`Choose ${label.toLowerCase()} file`}
            disabled={busy}
            onChange={(e) => pick(e.target.files?.[0])}
            className="block text-sm text-soil file:mr-3 file:rounded file:border file:border-soil/25 file:bg-transparent file:px-3 file:py-1.5 file:text-soil"
          />
          {value && (
            <button type="button" className={btnPlain} onClick={() => onChange("")}>
              Remove
            </button>
          )}
          {busy && <p role="status" className="text-sm text-soil/75">Uploading…</p>}
          {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
        </div>
      </div>
      <p className="mt-1 text-xs text-soil/70">Choose a JPG, PNG or WebP. It is shrunk automatically. Pick Save afterwards to keep it.</p>
    </div>
  );
}
