"use client";

import { useState } from "react";
import { api, money, when, STATUS_LABEL, PAYMENT_LABEL, METHOD_LABEL } from "@/lib/adminUi";

type Order = {
  orderNumber: string; status: string; paymentStatus: string; paymentMethod: string; createdAt: string;
  subtotal: number; shipping: number; discount: number; total: number;
  items: { name: string; quantity: number; unitPrice: number }[];
  history: { status: string; at: string }[];
};

const field = "w-full border border-soil/20 rounded px-4 py-2 bg-white/60";

export default function TrackForm({ whatsappNumber }: { whatsappNumber: string }) {
  const [num, setNum] = useState("");
  const [phone, setPhone] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setOrder(null);
    const r = await api<{ order: Order }>("/api/orders/track", { method: "POST", body: { orderNumber: num, phone } });
    setBusy(false);
    if (r.ok) { setOrder(r.data.order); return; }
    setError(
      r.error === "rate_limited" ? "Too many tries. Please wait a while, or message us on WhatsApp."
      : r.error === "invalid" ? "Enter your order number (like NS-ABCD2345) and the mobile number you ordered with."
      : "We couldn't find an order with that number and mobile number. Check both and try again."
    );
  }

  return (
    <div className="mx-auto max-w-xl px-6 py-12">
      <h1 className="mb-2 font-display text-3xl text-soil">Track your order</h1>
      <p className="mb-6 text-soil/70">Enter the order number from your confirmation and the mobile number you ordered with.</p>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="tr-num" className="mb-1 block text-sm text-soil/70">Order number</label>
          <input id="tr-num" required placeholder="NS-ABCD2345" autoCapitalize="characters" value={num} onChange={(e) => setNum(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="tr-phone" className="mb-1 block text-sm text-soil/70">Mobile number</label>
          <input id="tr-phone" required type="tel" inputMode="tel" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={busy} className="w-full rounded bg-leaf py-3 text-cream hover:bg-leaf/90 disabled:opacity-50">
          {busy ? "Looking…" : "Find my order"}
        </button>
      </form>

      {order && (
        <section className="mt-8 rounded border border-soil/10 bg-white/50 p-5" aria-live="polite">
          <p className="text-sm text-soil/75">{order.orderNumber}</p>
          <p className="mt-1 font-display text-2xl text-leaf">{STATUS_LABEL[order.status] ?? order.status}</p>
          <p className="text-sm text-soil/70">{METHOD_LABEL[order.paymentMethod]} · {PAYMENT_LABEL[order.paymentStatus]}</p>
          <ul className="mt-4 divide-y divide-soil/10 text-sm">
            {order.items.map((i, k) => (
              <li key={k} className="flex justify-between py-2"><span>{i.quantity} × {i.name}</span><span>{money(i.quantity * i.unitPrice)}</span></li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt>Delivery</dt><dd>{order.shipping === 0 ? "Free" : money(order.shipping)}</dd></div>
            <div className="flex justify-between font-medium"><dt>Total</dt><dd>{money(order.total)}</dd></div>
          </dl>
          <ol className="mt-4 space-y-1 text-sm text-soil/80">
            {order.history.map((h, k) => <li key={k}>{STATUS_LABEL[h.status] ?? h.status} — {when(h.at)}</li>)}
          </ol>
          <a className="mt-5 inline-block text-sm text-leaf underline" target="_blank" rel="noopener noreferrer"
            href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hi Nayab Seeds, about my order ${order.orderNumber}.`)}`}>
            Questions? Message us on WhatsApp
          </a>
        </section>
      )}
    </div>
  );
}
