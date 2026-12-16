import type { Metadata } from "next";
import { PolicyPage } from "@/components/PolicyPage";

export const metadata: Metadata = { title: "How ordering works — Nayab Seeds" };

export default function TermsPage() {
  return (
    <PolicyPage title="How ordering works">
      <p>This page describes how orders work in this shop.</p>
      <h2>Placing and confirming an order</h2>
      <ul>
        <li>Placing an order is a request to buy. An order is accepted only when we confirm it.</li>
        <li>We confirm every order by hand, usually by WhatsApp or phone, before it ships.</li>
        <li>If an item is no longer available, or we cannot confirm your order, we will tell you and the order is cancelled.</li>
      </ul>
      <h2>Prices and stock</h2>
      <ul>
        <li>Prices are in Pakistani rupees and are checked by our system when you place your order.</li>
        <li>Stock is limited. Seeds in a pending order are set aside and cannot be bought by others until the order is confirmed or cancelled.</li>
        <li>Discount codes work only within their own rules (minimum order, expiry and number of uses).</li>
      </ul>
      <h2>Payment and delivery</h2>
      <p>See <a className="text-leaf underline" href="/shipping">Shipping and delivery</a> for payment options, fees and delivery times, and <a className="text-leaf underline" href="/returns">Returns and refunds</a> for problems with an order.</p>
    </PolicyPage>
  );
}
