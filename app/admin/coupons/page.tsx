"use client";

import { useCallback, useEffect, useState } from "react";
import { api, explain, money, when } from "@/lib/adminUi";
import { btnPlain, btnPrimary, Card, input, Labeled, Notice } from "@/components/admin/ui";

type C = { code: string; kind: "percent" | "fixed"; value: number; min_subtotal_pkr: number; max_uses: number | null; used_count: number; expires_at: string | null; is_active: number };

export default function CouponsPage() {
  const [rows, setRows] = useState<C[] | null>(null);
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("");
  const [min, setMin] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ coupons: C[] }>("/api/admin/coupons");
    if (r.ok) setRows(r.data.coupons); else setMsg({ kind: "error", text: explain(r.error) });
  }, []);
  useEffect(() => { load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await api("/api/admin/coupons", {
      method: "POST",
      body: {
        code, kind, value: value.trim() === "" ? NaN : Number(value),
        minSubtotal: min.trim() === "" ? 0 : Number(min),
        maxUses: maxUses.trim() === "" ? null : Number(maxUses),
        expiresOn: expiresOn || null,
      },
    });
    setBusy(false);
    if (r.ok) { setMsg({ kind: "ok", text: "Discount code created." }); setCode(""); setValue(""); setMin(""); setMaxUses(""); setExpiresOn(""); load(); }
    else setMsg({ kind: "error", text: explain(r.error) });
  }
  async function toggle(c: C) {
    const r = await api(`/api/admin/coupons/${encodeURIComponent(c.code)}`, { method: "PATCH", body: { isActive: !c.is_active } });
    if (r.ok) { setMsg({ kind: "ok", text: c.is_active ? "Code switched off." : "Code switched on." }); load(); }
    else setMsg({ kind: "error", text: explain(r.error) });
  }

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl text-soil">Discount codes</h1>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <Card title="New code">
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-3">
          <Labeled label="Code" hint="Letters, numbers, - or _"><input required value={code} maxLength={30} onChange={(e) => setCode(e.target.value.toUpperCase())} className={input} /></Labeled>
          <Labeled label="Type">
            <select value={kind} onChange={(e) => setKind(e.target.value as "percent" | "fixed")} className={input}>
              <option value="percent">Percent off</option>
              <option value="fixed">Rupees off</option>
            </select>
          </Labeled>
          <Labeled label={kind === "percent" ? "Percent (1–100)" : "Rupees off"}><input required inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} className={input} /></Labeled>
          <Labeled label="Minimum order (Rs)" hint="Empty = no minimum"><input inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} className={input} /></Labeled>
          <Labeled label="Most times it can be used" hint="Empty = unlimited"><input inputMode="numeric" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} className={input} /></Labeled>
          <Labeled label="Last day it works" hint="Empty = no end date"><input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} className={input} /></Labeled>
          <div className="sm:col-span-3"><button disabled={busy} className={btnPrimary}>{busy ? "Saving…" : "Create code"}</button></div>
        </form>
      </Card>
      {rows && rows.length === 0 && <p className="text-soil/75">No codes yet.</p>}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-soil/10 rounded border border-soil/10 bg-white/50">
          {rows.map((c) => (
            <li key={c.code} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div>
                <p className="text-soil"><strong>{c.code}</strong> {!c.is_active && <span className="ml-1 rounded bg-soil/10 px-2 py-0.5 text-xs">Off</span>}</p>
                <p className="text-soil/75">
                  {c.kind === "percent" ? `${c.value}% off` : `${money(c.value)} off`}
                  {c.min_subtotal_pkr > 0 && ` · orders from ${money(c.min_subtotal_pkr)}`}
                  {` · used ${c.used_count}${c.max_uses != null ? ` of ${c.max_uses}` : ""}`}
                  {c.expires_at && ` · until ${when(c.expires_at)}`}
                </p>
              </div>
              <button className={btnPlain} onClick={() => toggle(c)}>{c.is_active ? "Switch off" : "Switch on"}</button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-soil/70">Codes are switched off, never deleted, so old orders keep their record. A cancelled or rejected order gives its use back.</p>
    </div>
  );
}
