"use client";

import { useRef, useState } from "react";
import Turnstile from "@/components/Turnstile";

const field = "w-full border border-soil/20 rounded px-3 py-2 bg-white/60 text-sm";

const MESSAGES: Record<string, string> = {
  invalid_name: "Please enter your name.",
  invalid_body: "Please write at least a few words.",
  invalid_rating: "Please choose a star rating.",
  rate_limited: "Too many reviews from this connection. Please try again later.",
  bot_check_failed: "We couldn't confirm you're not a robot. Please try again.",
};

export default function ReviewForm({ productId, turnstileSiteKey }: { productId: string; turnstileSiteKey: string | null }) {
  const [rating, setRating] = useState(0);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [website, setWebsite] = useState(""); // hidden field: real people leave it empty
  const [token, setToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const key = useRef(crypto.randomUUID?.() ?? "");

  if (!turnstileSiteKey) return null;
  if (done)
    return (
      <p role="status" className="rounded border border-leaf/30 bg-leaf/5 p-4 text-sm text-soil">
        Thank you! Your review will appear here after we have read and approved it.
      </p>
    );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) return setError(MESSAGES.invalid_rating);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, rating, name, body, website, submissionKey: key.current, turnstileToken: token }),
      });
      const d = (await res.json().catch(() => null)) as { ok: boolean; error?: string } | null;
      if (d?.ok) { setDone(true); return; }
      setError(MESSAGES[d?.error ?? ""] ?? "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setToken(null);
    setResetSignal((n) => n + 1);
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <fieldset>
        <legend className="mb-1 text-sm text-soil/70">Your rating</legend>
        <div className="flex gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              onClick={() => setRating(n)}
              className={`text-2xl leading-none ${n <= rating ? "text-clay" : "text-soil/60"}`}
            >
              ★
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="rv-name" className="mb-1 block text-sm text-soil/70">Your name</label>
        <input id="rv-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor="rv-body" className="mb-1 block text-sm text-soil/70">Your review</label>
        <textarea id="rv-body" required minLength={5} maxLength={1000} rows={3} value={body} onChange={(e) => setBody(e.target.value)} className={field} />
      </div>
      <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", height: 0, overflow: "hidden" }}>
        <label>Website <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
      </div>
      <Turnstile siteKey={turnstileSiteKey} onToken={setToken} resetSignal={resetSignal} />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy || !token} className="rounded bg-leaf px-5 py-2 text-sm text-cream hover:bg-leaf/90 disabled:opacity-50">
        {busy ? "Sending…" : "Send review"}
      </button>
      <p className="text-xs text-soil/70">Reviews are checked by us before they are shown.</p>
    </form>
  );
}
