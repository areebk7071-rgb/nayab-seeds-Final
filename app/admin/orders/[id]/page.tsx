"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, explain, money, when, STATUS_LABEL, PAYMENT_LABEL, METHOD_LABEL } from "@/lib/adminUi";
import { btnDanger, btnPlain, btnPrimary, Card, input, Notice } from "@/components/admin/ui";

type Detail = {
  order: Record<string, string | number | null>;
  items: { id: string; product_name: string; quantity: number; unit_price_pkr: number }[];
  history: { id: number; from_status: string | null; to_status: string; actor: string; note: string | null; created_at: string }[];
};

// What the buttons offer. The server and database still enforce the real rules.
const NEXT: Record<string, { to: string; label: string; danger?: boolean; warn?: string }[]> = {
  pending_confirmation: [
    { to: "confirmed", label: "Confirm order", warn: "Confirming takes these items out of stock. Continue?" },
    { to: "cancelled", label: "Reject order", danger: true, warn: "Reject this order? The reserved stock will be released." },
  ],
  confirmed: [
    { to: "processing", label: "Start packing" },
    { to: "shipped", label: "Mark shipped" },
    { to: "cancelled", label: "Cancel order", danger: true, warn: "Cancel this order? Its stock goes back on the shelf." },
  ],
  processing: [
    { to: "shipped", label: "Mark shipped" },
    { to: "cancelled", label: "Cancel order", danger: true, warn: "Cancel this order? Its stock goes back on the shelf." },
  ],
  shipped: [
    { to: "delivered", label: "Mark delivered" },
    { to: "returned", label: "Mark returned", danger: true, warn: "Mark this order as returned?" },
  ],
  delivered: [{ to: "returned", label: "Mark returned", danger: true, warn: "Mark this order as returned?" }],
};
const PAY_NEXT: Record<string, { to: string; label: string }[]> = {
  unpaid: [{ to: "awaiting_verification", label: "Payment is being checked" }, { to: "paid", label: "Mark paid" }],
  awaiting_verification: [{ to: "paid", label: "Mark paid" }, { to: "unpaid", label: "Back to unpaid" }],
  paid: [{ to: "refunded", label: "Mark refunded" }],
  refunded: [],
};

export default function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await api<Detail>(`/api/admin/orders/${id}`);
    if (r.ok) setD(r.data); else setMsg({ kind: "error", text: explain(r.error) });
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function run(path: string, body: unknown, done: string, warn?: string) {
    if (warn && !window.confirm(warn)) return;
    setBusy(true); setMsg(null);
    const r = await api(path, { method: "POST", body });
    setBusy(false);
    if (r.ok) { setMsg({ kind: "ok", text: done }); setNote(""); await load(); }
    else setMsg({ kind: "error", text: explain(r.error) });
  }

  if (!d) return msg ? <Notice kind="error">{msg.text}</Notice> : <p className="text-soil/60">Loading…</p>;
  const o = d.order as Record<string, string | number>;
  const status = String(o.status);
  const pay = String(o.payment_status);
  const wa = `https://wa.me/${String(o.phone).replace(/^0/, "92")}?text=${encodeURIComponent(`Hi ${o.customer_name}, this is Nayab Seeds about your order ${o.order_number}.`)}`;

  return (
    <div className="space-y-5">
      <p><Link href="/admin/orders" className="text-sm text-leaf underline">← All orders</Link></p>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-3xl text-soil">{String(o.order_number)}</h1>
        <p className="text-soil/70">{STATUS_LABEL[status]} · {PAYMENT_LABEL[pay]}</p>
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      <Card title="Actions">
        {(NEXT[status] ?? []).length === 0 ? (
          <p className="text-sm text-soil/60">No more status changes for this order.</p>
        ) : (
          <div className="space-y-3">
            <label className="block text-sm text-soil/70">
              Note (optional, saved in the order history)
              <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className={`${input} mt-1`} />
            </label>
            <div className="flex flex-wrap gap-2">
              {NEXT[status].map((a) => (
                <button
                  key={a.to}
                  disabled={busy}
                  className={a.danger ? btnDanger : btnPrimary}
                  onClick={() => run(`/api/admin/orders/${id}/status`, { status: a.to, note: note || undefined }, `Order is now: ${STATUS_LABEL[a.to]}.`, a.warn)}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {(PAY_NEXT[pay] ?? []).length > 0 && !(status === "cancelled" && pay !== "paid") && (
          <div className="mt-4 border-t border-soil/10 pt-3">
            <p className="text-sm text-soil/70 mb-2">Payment</p>
            <div className="flex flex-wrap gap-2">
              {PAY_NEXT[pay].map((a) => (
                <button key={a.to} disabled={busy} className={btnPlain}
                  onClick={() => run(`/api/admin/orders/${id}/payment`, { paymentStatus: a.to }, `Payment is now: ${PAYMENT_LABEL[a.to]}.`)}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card title="Customer">
          <p>{String(o.customer_name)}</p>
          <p><a href={`tel:${o.phone}`} className="text-leaf underline">{String(o.phone)}</a>{" · "}
            <a href={wa} target="_blank" rel="noopener noreferrer" className="text-leaf underline">WhatsApp</a></p>
          {o.email && <p className="text-soil/70">{String(o.email)}</p>}
          <p className="mt-2 whitespace-pre-line">{String(o.address)}</p>
          <p>{String(o.city)}{o.province ? `, ${o.province}` : ""}</p>
          {o.notes && <p className="mt-2 text-soil/70">Note from customer: {String(o.notes)}</p>}
        </Card>
        <Card title="Order">
          <ul className="divide-y divide-soil/10 text-sm">
            {d.items.map((i) => (
              <li key={i.id} className="flex justify-between py-2">
                <span>{i.quantity} × {i.product_name}</span><span>{money(i.quantity * i.unit_price_pkr)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt>Items</dt><dd>{money(Number(o.subtotal_pkr))}</dd></div>
            <div className="flex justify-between"><dt>Delivery</dt><dd>{money(Number(o.shipping_pkr))}</dd></div>
            {Number(o.discount_pkr) > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{money(Number(o.discount_pkr))}</dd></div>}
            <div className="flex justify-between font-medium"><dt>Total</dt><dd>{money(Number(o.total_pkr))}</dd></div>
          </dl>
          <p className="mt-2 text-sm text-soil/70">{METHOD_LABEL[String(o.payment_method)]} · placed {when(String(o.created_at))}</p>
        </Card>
      </div>

      <Card title="History">
        <ol className="space-y-2 text-sm">
          {d.history.map((h) => (
            <li key={h.id}>
              <strong>{STATUS_LABEL[h.to_status]}</strong> — {when(h.created_at)} · {h.actor}
              {h.note && <span className="text-soil/70"> — {h.note}</span>}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
