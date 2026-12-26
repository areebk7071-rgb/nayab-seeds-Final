"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/context/CartContext";
import Turnstile from "@/components/Turnstile";

export type CheckoutZone = {
  id: string;
  name: string;
  fee: number;
  freeOver: number | null;
  estimate: string | null;
};

const money = (n: number) => `Rs ${n.toLocaleString("en-PK")}`;

const MESSAGES: Record<string, string> = {
  invalid_name: "Please enter your full name.",
  invalid_phone: "Enter a Pakistani mobile number like 0300 1234567.",
  invalid_address: "Please enter your delivery address.",
  invalid_city: "Please enter your city.",
  invalid_email: "That email address doesn't look right.",
  invalid_shipping_zone: "Please choose where we are delivering.",
  invalid_payment_method: "Please choose a payment method.",
  insufficient_stock: "Sorry, one of your items no longer has enough stock. Remove it or lower the quantity and try again.",
  product_unavailable: "Sorry, one of your items is no longer available. Remove it and try again.",
  price_changed: "A price just changed. Please reload this page and check your cart.",
  rate_limited: "Too many attempts. Please wait a while and try again, or message us on WhatsApp.",
  invalid_coupon: "That discount code is not valid, has expired, or has been used up. Remove it or try another.",
  coupon_min_subtotal: "Your items do not reach the minimum amount for that discount code.",
  rate_limited_coupon: "Too many code attempts. Please wait a while.",
  bot_check_failed: "We couldn't confirm you're not a robot. Please try again.",
};
const friendly = (code: string) =>
  MESSAGES[code] ?? "Something went wrong and your order was not placed. Please try again, or message us on WhatsApp.";

const field = "w-full border border-soil/20 rounded px-4 py-2 bg-white/60";
const label = "block text-sm text-soil/70 mb-1";

export default function CheckoutForm({
  zones,
  turnstileSiteKey,
  bankAvailable,
}: {
  zones: CheckoutZone[];
  turnstileSiteKey: string | null;
  bankAvailable: boolean;
}) {
  const { lines, total: subtotal, removeFromCart, clearCart } = useCart();
  const router = useRouter();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvince] = useState("");
  const [notes, setNotes] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [payment, setPayment] = useState<"cod" | "bank_transfer">("cod");
  const [token, setToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);

  // One key per order attempt: a double click or retry can never create two
  // orders. A new key is made whenever the cart changes.
  const cartSignature = lines.map((l) => `${l.product.id}x${l.quantity}`).join(",");
  const submissionKey = useRef("");
  useEffect(() => {
    submissionKey.current = crypto.randomUUID();
    // The discount depends on the items, so it is worked out again after any cart change.
    setCoupon(null);
    setCouponMsg(null);
  }, [cartSignature]);

  async function applyCoupon() {
    if (!couponInput.trim()) return;
    setCouponBusy(true);
    setCouponMsg(null);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: couponInput, items: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })) }),
      });
      const d = (await res.json().catch(() => null)) as
        | { ok: true; code: string; discount: number }
        | { ok: false; error: string; minSubtotal?: number }
        | null;
      if (d && d.ok) {
        setCoupon({ code: d.code, discount: d.discount });
        if (d.discount > 0) submissionKey.current = crypto.randomUUID();
      } else if (d && d.error === "coupon_min_subtotal") {
        setCouponMsg(d.minSubtotal ? `Add items to reach ${money(d.minSubtotal)} to use this code.` : friendly("coupon_min_subtotal"));
      } else if (res.status === 429) setCouponMsg(friendly("rate_limited_coupon"));
      else setCouponMsg(friendly("invalid_coupon"));
    } catch {
      setCouponMsg("Could not check the code. Please try again.");
    }
    setCouponBusy(false);
  }

  const zone = zones.find((z) => z.id === zoneId) ?? null;
  const shipping = useMemo(() => {
    if (!zone) return null;
    return zone.freeOver != null && subtotal >= zone.freeOver ? 0 : zone.fee;
  }, [zone, subtotal]);

  const discount = coupon?.discount ?? 0;
  const ready = Boolean(turnstileSiteKey) && zones.length > 0;
  const canSubmit = ready && Boolean(zoneId) && Boolean(token) && !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || lines.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          submissionKey: submissionKey.current,
          items: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
          paymentMethod: payment,
          shippingZoneId: zoneId,
          couponCode: coupon?.code,
          customer: {
            name,
            phone,
            email: email.trim() || undefined,
            address,
            city,
            province: province.trim() || undefined,
            notes: notes.trim() || undefined,
          },
          turnstileToken: token,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; orderNumber: string; totalPkr: number }
        | { ok: false; error: string }
        | null;
      if (data && data.ok) {
        try {
          sessionStorage.setItem(
            "ns_last_order",
            JSON.stringify({
              orderNumber: data.orderNumber,
              totalPkr: data.totalPkr,
              paymentMethod: payment,
              items: lines.map((l) => ({ name: l.product.name, quantity: l.quantity })),
              customer: { name, phone, address, city, area: zone?.name },
            })
          );
        } catch {
          /* private mode: the confirmation page still shows the order number */
        }
        clearCart();
        router.push(`/checkout/success?order=${encodeURIComponent(data.orderNumber)}`);
        return;
      }
      setError(friendly(data && !data.ok ? data.error : "order_failed"));
    } catch {
      setError(friendly("order_failed"));
    }
    // The bot-check token works once, so get a fresh one before any retry.
    setToken(null);
    setResetSignal((n) => n + 1);
    setSubmitting(false);
  }

  if (lines.length === 0) {
    return (
      <div className="px-6 py-10 max-w-2xl mx-auto">
        <p className="text-soil/75">Your cart is empty.</p>
      </div>
    );
  }

  return (
    <div className="px-6 py-10 max-w-2xl mx-auto">
      <h1 className="font-display text-3xl text-soil mb-8">Checkout</h1>

      <div className="mb-8 space-y-3">
        {lines.map((line) => (
          <div
            key={line.product.id}
            className="flex justify-between items-center border-b border-soil/10 pb-3"
          >
            <div>
              <p className="text-soil">{line.product.name}</p>
              <p className="text-soil/70 text-sm">Qty: {line.quantity}</p>
            </div>
            <div className="flex items-center gap-4">
              <p className="text-clay">{money(line.product.price * line.quantity)}</p>
              <button
                type="button"
                onClick={() => removeFromCart(line.product.id)}
                className="text-soil/70 text-sm hover:text-soil"
              >
                Remove
              </button>
            </div>
          </div>
        ))}
        <div className="flex justify-between text-soil/80 pt-2">
          <span>Items</span>
          <span>{money(subtotal)}</span>
        </div>
        <div className="flex justify-between text-soil/80">
          <span>Delivery</span>
          <span>{shipping === null ? "Choose a delivery area" : shipping === 0 ? "Free" : money(shipping)}</span>
        </div>
        {coupon && (
          <div className="flex justify-between text-soil/80">
            <span>Discount ({coupon.code})</span>
            <span>−{money(discount)}</span>
          </div>
        )}
        <div className="flex justify-between font-medium">
          <span>Total</span>
          <span>{shipping === null ? money(subtotal - discount) + " + delivery" : money(subtotal - discount + shipping)}</span>
        </div>
        <p className="text-xs text-soil/70">We confirm the final amount when your order is placed.</p>

        <div className="pt-2">
          <label htmlFor="co-coupon" className={label}>Discount code (optional)</label>
          <div className="flex gap-2">
            <input
              id="co-coupon"
              value={couponInput}
              maxLength={30}
              onChange={(e) => { setCouponInput(e.target.value); setCouponMsg(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCoupon(); } }}
              className={field}
              autoCapitalize="characters"
            />
            {coupon ? (
              <button type="button" onClick={() => { setCoupon(null); setCouponInput(""); }} className="rounded border border-soil/25 px-4 text-sm text-soil hover:bg-soil/5">
                Remove
              </button>
            ) : (
              <button type="button" disabled={couponBusy || !couponInput.trim()} onClick={applyCoupon} className="rounded border border-soil/25 px-4 text-sm text-soil hover:bg-soil/5 disabled:opacity-50">
                {couponBusy ? "Checking…" : "Apply"}
              </button>
            )}
          </div>
          {couponMsg && <p role="alert" className="mt-1 text-sm text-red-700">{couponMsg}</p>}
          {coupon && <p role="status" className="mt-1 text-sm text-leaf">Code applied: you save {money(discount)}.</p>}
        </div>
      </div>

      {!ready && (
        <p className="mb-6 rounded border border-clay/40 bg-clay/10 p-4 text-sm text-soil">
          Online ordering is not open yet. Message us on WhatsApp to place an order.
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="co-name" className={label}>Full name</label>
          <input id="co-name" required autoComplete="name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="co-phone" className={label}>Mobile number</label>
          <input id="co-phone" required type="tel" inputMode="tel" autoComplete="tel" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="co-email" className={label}>Email (optional)</label>
          <input id="co-email" type="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="co-address" className={label}>Delivery address</label>
          <textarea id="co-address" required autoComplete="street-address" maxLength={300} rows={3} value={address} onChange={(e) => setAddress(e.target.value)} className={field} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="co-city" className={label}>City</label>
            <input id="co-city" required autoComplete="address-level2" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} className={field} />
          </div>
          <div>
            <label htmlFor="co-province" className={label}>Province (optional)</label>
            <input id="co-province" autoComplete="address-level1" maxLength={60} value={province} onChange={(e) => setProvince(e.target.value)} className={field} />
          </div>
        </div>
        <div>
          <label htmlFor="co-zone" className={label}>Delivery area</label>
          <select id="co-zone" required value={zoneId} onChange={(e) => setZoneId(e.target.value)} className={field}>
            <option value="">Choose…</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name} — {money(z.fee)}
              </option>
            ))}
          </select>
          {zone && (zone.freeOver != null || zone.estimate) && (
            <p className="mt-1 text-xs text-soil/75">
              {zone.freeOver != null && <>Free delivery on orders of {money(zone.freeOver)} or more. </>}
              {zone.estimate && <>Delivery time: {zone.estimate}.</>}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="co-notes" className={label}>Notes for delivery (optional)</label>
          <textarea id="co-notes" maxLength={500} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={field} />
        </div>

        <fieldset>
          <legend className={label}>Payment</legend>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-soil">
              <input type="radio" name="payment" checked={payment === "cod"} onChange={() => setPayment("cod")} />
              Cash on delivery
            </label>
            {bankAvailable && (
              <label className="flex items-center gap-2 text-soil">
                <input type="radio" name="payment" checked={payment === "bank_transfer"} onChange={() => setPayment("bank_transfer")} />
                Bank transfer (details shown after you order)
              </label>
            )}
          </div>
        </fieldset>

        {turnstileSiteKey && (
          <Turnstile siteKey={turnstileSiteKey} onToken={setToken} resetSignal={resetSignal} />
        )}

        {error && (
          <p role="alert" className="text-red-700 text-sm">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full bg-leaf text-cream py-3 rounded hover:bg-leaf/90 transition-colors disabled:opacity-50"
        >
          {submitting ? "Placing order…" : "Place order"}
        </button>
        <p className="text-xs text-soil/70 text-center">
          After you place your order, you can send it to us on WhatsApp. We confirm every order by WhatsApp or phone before it ships.
        </p>
      </form>
    </div>
  );
}
