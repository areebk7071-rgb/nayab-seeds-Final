"use client";

import { useCallback, useEffect, useState } from "react";
import { api, explain, when } from "@/lib/adminUi";
import { btnDanger, btnPlain, btnPrimary, input, Notice } from "@/components/admin/ui";

type R = { id: string; product_name: string; rating: number; author_name: string; body: string; status: string; created_at: string };
const LABEL: Record<string, string> = { pending: "Waiting", approved: "Approved", rejected: "Rejected" };

export default function ReviewsPage() {
  const [status, setStatus] = useState("pending");
  const [rows, setRows] = useState<R[] | null>(null);
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ reviews: R[] }>(`/api/admin/reviews?status=${status}`);
    if (r.ok) setRows(r.data.reviews); else setMsg({ kind: "error", text: explain(r.error) });
  }, [status]);
  useEffect(() => { load(); }, [load]);

  async function set(id: string, to: string) {
    setBusy(true); setMsg(null);
    const r = await api(`/api/admin/reviews/${id}`, { method: "POST", body: { status: to } });
    setBusy(false);
    if (r.ok) { setMsg({ kind: "ok", text: to === "approved" ? "Review approved. It is now visible in the shop." : to === "rejected" ? "Review rejected. It will not be shown." : "Review moved back to waiting." }); load(); }
    else setMsg({ kind: "error", text: explain(r.error) });
  }

  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl text-soil">Reviews</h1>
      <label className="block text-sm text-soil/70">
        Show
        <select value={status} onChange={(e) => { setRows(null); setStatus(e.target.value); }} className={`${input} mt-1 max-w-xs`}>
          {Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {!rows && <p className="text-soil/75">Loading…</p>}
      {rows && rows.length === 0 && <p className="text-soil/75">No reviews here.</p>}
      <ul className="space-y-3">
        {rows?.map((r) => (
          <li key={r.id} className="rounded border border-soil/10 bg-white/50 p-4">
            <p className="text-sm text-soil/75">{r.product_name} · {when(r.created_at)}</p>
            <p className="mt-1"><span className="text-clay" role="img" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}</span> <strong>{r.author_name}</strong></p>
            <p className="mt-1 whitespace-pre-line text-soil/80">{r.body}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {r.status !== "approved" && <button disabled={busy} className={btnPrimary} onClick={() => set(r.id, "approved")}>Approve</button>}
              {r.status !== "rejected" && <button disabled={busy} className={btnDanger} onClick={() => set(r.id, "rejected")}>Reject</button>}
              {r.status === "rejected" && <button disabled={busy} className={btnPlain} onClick={() => set(r.id, "pending")}>Move back to waiting</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
