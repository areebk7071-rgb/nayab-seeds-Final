"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, explain, money, when, STATUS_LABEL, PAYMENT_LABEL, METHOD_LABEL } from "@/lib/adminUi";
import { btnPlain, btnPrimary, input, Notice } from "@/components/admin/ui";

type Row = {
  id: string; order_number: string; status: string; payment_method: string; payment_status: string;
  customer_name: string; phone: string; city: string; total_pkr: number; created_at: string;
};

export default function OrdersPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const p = new URLSearchParams({ limit: "100" });
    if (status) p.set("status", status);
    if (applied) p.set("q", applied);
    const r = await api<{ orders: Row[] }>(`/api/admin/orders?${p}`);
    if (r.ok) { setRows(r.data.orders); setError(null); } else setError(explain(r.error));
  }, [status, applied]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl text-soil">Orders</h1>
      <form
        onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="text-sm text-soil/70">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${input} mt-1`}>
            <option value="">All</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="text-sm text-soil/70 flex-1 min-w-[12rem]">
          Order number, phone or name
          <input value={q} onChange={(e) => setQ(e.target.value)} className={`${input} mt-1`} />
        </label>
        <button className={btnPrimary}>Search</button>
        {applied && <button type="button" className={btnPlain} onClick={() => { setQ(""); setApplied(""); }}>Clear</button>}
      </form>

      {error && <Notice kind="error">{error}</Notice>}
      {!rows && !error && <p className="text-soil/75">Loading…</p>}
      {rows && rows.length === 0 && <p className="text-soil/75">No orders match.</p>}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Orders table">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-soil/70 border-b border-soil/10">
                <th className="py-2 pr-4">Order</th><th className="py-2 pr-4">Customer</th>
                <th className="py-2 pr-4">Total</th><th className="py-2 pr-4">Payment</th>
                <th className="py-2 pr-4">Status</th><th className="py-2 pr-4">Placed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="border-b border-soil/5 align-top">
                  <td className="py-3 pr-4"><Link href={`/admin/orders/${o.id}`} className="text-leaf underline">{o.order_number}</Link></td>
                  <td className="py-3 pr-4">{o.customer_name}<br /><span className="text-soil/75">{o.phone} · {o.city}</span></td>
                  <td className="py-3 pr-4 whitespace-nowrap">{money(o.total_pkr)}</td>
                  <td className="py-3 pr-4">{METHOD_LABEL[o.payment_method]}<br /><span className="text-soil/75">{PAYMENT_LABEL[o.payment_status]}</span></td>
                  <td className="py-3 pr-4">{STATUS_LABEL[o.status]}</td>
                  <td className="py-3 pr-4 whitespace-nowrap">{when(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
