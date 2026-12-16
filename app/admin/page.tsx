"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, explain, money, STATUS_LABEL, METHOD_LABEL } from "@/lib/adminUi";
import { Card, Notice } from "@/components/admin/ui";

type Summary = {
  counts: Record<string, number>;
  today: { orders: number; value_pkr: number };
  lowStock: { id: string; name: string; available: number; low_stock_threshold: number }[];
  pendingReviews: number;
  awaiting: { id: string; order_number: string; customer_name: string; city: string; total_pkr: number; payment_method: string }[];
};

export default function AdminOverview() {
  const [s, setS] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Summary>("/api/admin/summary").then((r) => (r.ok ? setS(r.data) : setError(explain(r.error))));
  }, []);

  if (error) return <Notice kind="error">{error}</Notice>;
  if (!s) return <p className="text-soil/60">Loading…</p>;

  const open = ["confirmed", "processing", "shipped"].reduce((n, k) => n + (s.counts[k] ?? 0), 0);
  const tiles: [string, string][] = [
    ["Waiting for your confirmation", String(s.counts.pending_confirmation ?? 0)],
    ["Confirmed, not yet delivered", String(open)],
    ["Reviews waiting", String(s.pendingReviews ?? 0)],
    ["Orders today", String(s.today.orders)],
    ["Value of today's orders", money(s.today.value_pkr)],
  ];

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl text-soil">Overview</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded border border-soil/10 bg-white/50 p-4">
            <p className="text-sm text-soil/60">{label}</p>
            <p className="mt-1 text-2xl text-soil">{value}</p>
          </div>
        ))}
      </div>

      <Card title="Orders waiting for confirmation">
        {s.awaiting.length === 0 ? (
          <p className="text-soil/60 text-sm">Nothing waiting.</p>
        ) : (
          <ul className="divide-y divide-soil/10">
            {s.awaiting.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-leaf">
                  <span>
                    <strong>{o.order_number}</strong> — {o.customer_name}, {o.city}
                  </span>
                  <span className="text-sm text-soil/70">
                    {money(o.total_pkr)} · {METHOD_LABEL[o.payment_method]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Running low">
        {s.lowStock.length === 0 ? (
          <p className="text-soil/60 text-sm">All active products have enough stock.</p>
        ) : (
          <ul className="divide-y divide-soil/10 text-sm">
            {s.lowStock.map((p) => (
              <li key={p.id} className="flex justify-between py-2">
                <Link href="/admin/products" className="hover:text-leaf">{p.name}</Link>
                <span className={p.available <= 0 ? "text-red-700" : "text-clay"}>
                  {p.available <= 0 ? "Sold out" : `${p.available} available`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs text-soil/50">
        Status names: {Object.values(STATUS_LABEL).join(", ")}.
      </p>
    </div>
  );
}
