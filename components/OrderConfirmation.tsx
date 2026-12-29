"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { parseSaved, whatsappUrl, type WaOrder } from "@/lib/whatsapp";

type Saved = WaOrder;
type Bank = { name: string; accountTitle: string; accountNumber: string; instructions: string | null };

const AUTO_SECONDS = 4;
const money = (n: number) => `Rs ${n.toLocaleString("en-PK")}`;

export default function OrderConfirmation({
  order,
  bank,
  whatsappNumber,
}: {
  order: string | null;
  bank: Bank | null;
  whatsappNumber: string;
}) {
  // Only an order number in the exact format we issue is shown back.
  const orderNumber = order && /^NS-[A-Z0-9]{8}$/.test(order) ? order : null;
  const [saved, setSaved] = useState<Saved | null>(null);
  useEffect(() => {
    try {
      const s = parseSaved(sessionStorage.getItem("ns_last_order"));
      if (s && s.orderNumber === orderNumber) setSaved(s);
    } catch {
      /* not available: we just show the order number */
    }
  }, [orderNumber]);

  const wa = whatsappUrl(whatsappNumber, saved, orderNumber);

  // Cash-on-delivery orders open WhatsApp by themselves a few seconds after the
  // order is saved, so the customer does not need another tap on this page.
  // (They still press Send inside WhatsApp: no website can send for them.)
  // Bank-transfer customers first need to read the account details, so they
  // keep the button instead. It runs once per order, so Back never loops.
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!saved || saved.paymentMethod !== "cod" || !orderNumber) return;
    try {
      const flag = `ns_wa_auto_${orderNumber}`;
      if (sessionStorage.getItem(flag)) return;
      sessionStorage.setItem(flag, "1");
      setCount(AUTO_SECONDS);
    } catch {
      /* no storage: no automatic opening, the button still works */
    }
  }, [saved, orderNumber]);
  useEffect(() => {
    if (count === null) return;
    if (count <= 0) { window.location.assign(wa); return; }
    const id = setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(id);
  }, [count, wa]);

  return (
    <div className="px-6 py-16 max-w-xl mx-auto">
      <h1 className="font-display text-3xl text-soil mb-4">Order received</h1>
      {orderNumber ? (
        <>
          <p className="text-soil/80">Your order number is</p>
          <p className="font-display text-3xl text-leaf my-2 select-all">{orderNumber}</p>
          <p className="text-sm text-soil/75 mb-6">Keep this number. You can use it with your phone number to ask about your order.</p>
        </>
      ) : (
        <p className="text-soil/70 mb-6">Thank you. We&apos;ve received your order.</p>
      )}

      {saved && (
        <p className="mb-6 text-soil">
          Total: <strong>{money(saved.totalPkr)}</strong>
          {saved.paymentMethod === "cod" ? " — pay in cash when your order arrives." : ""}
        </p>
      )}

      {saved?.paymentMethod === "bank_transfer" && bank && (
        <div className="mb-6 rounded border border-soil/15 bg-white/60 p-4 text-sm text-soil">
          <p className="font-medium mb-2">Pay by bank transfer</p>
          <p>Bank: {bank.name}</p>
          <p>Account title: {bank.accountTitle}</p>
          <p>Account number: {bank.accountNumber}</p>
          {bank.instructions && <p className="mt-2 whitespace-pre-line text-soil/80">{bank.instructions}</p>}
          <p className="mt-2 text-soil/80">Send your payment screenshot on WhatsApp with your order number.</p>
        </div>
      )}

      {count !== null && count > 0 ? (
        <div role="status" aria-live="polite" className="mb-4 rounded border border-leaf/30 bg-leaf/5 p-4 text-soil">
          <p className="mb-1"><strong>Your order is saved.</strong> Opening WhatsApp in {count}…</p>
          <p className="text-sm text-soil/75">Your order details are already typed in. Just press Send in WhatsApp.</p>
          <button type="button" onClick={() => setCount(null)} className="mt-2 text-sm underline underline-offset-2 text-soil/80">
            Stay on this page
          </button>
        </div>
      ) : (
        <p className="text-soil/80 mb-2">
          <strong>Your order is saved.</strong> Tap the green button to send the details to us on WhatsApp. It helps us confirm faster.
        </p>
      )}
      <p className="text-soil/70 mb-6">
        We&apos;ll confirm your order on WhatsApp or by phone before it ships.
      </p>
      <div className="flex flex-wrap gap-3">
        <a href={wa} target="_blank" rel="noopener noreferrer" onClick={() => setCount(null)} className="rounded bg-leaf px-6 py-3 text-cream hover:bg-leaf/90">
          Send this order on WhatsApp
        </a>
        <Link href="/" className="rounded border border-soil/25 px-6 py-3 text-soil hover:bg-soil/5">
          Back to the shop
        </Link>
      </div>
    </div>
  );
}
