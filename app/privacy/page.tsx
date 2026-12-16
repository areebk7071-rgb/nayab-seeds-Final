import type { Metadata } from "next";
import { PolicyPage, Placeholder } from "@/components/PolicyPage";
import { getEnv } from "@/lib/server/context";
import { getShopInfo } from "@/lib/server/settings";

export const metadata: Metadata = { title: "Privacy — Nayab Seeds" };
export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  const info = await getShopInfo(getEnv().DB);
  return (
    <PolicyPage title="Privacy">
      <p>This page explains what information this shop collects and why.</p>
      <h2>What we collect</h2>
      <ul>
        <li><strong>When you order:</strong> your name, mobile number, delivery address, city, and optionally your email, province and delivery notes.</li>
        <li><strong>When you write a review:</strong> the name you type and your review text.</li>
        <li><strong>Automatically:</strong> a short scrambled form of your connection address, used only to limit repeated requests and stop spam. Your full address is not saved with your order.</li>
      </ul>
      <h2>Why</h2>
      <ul>
        <li>To confirm, pack, deliver and track your order, and to contact you about it.</li>
        <li>To show approved reviews on product pages.</li>
      </ul>
      <h2>Your cart and order tracking</h2>
      <p>Your cart is kept in your browser and is not saved on our servers until you place an order. The order tracking page shows your order status only; it never shows your address.</p>
      <h2>Who handles it</h2>
      <p>The shop runs on Cloudflare, which hosts the website and our order database and provides the spam check shown at checkout and on review forms. We do not sell your information.</p>
      <h2>Keeping and removing your information</h2>
      <Placeholder tag="[PRIVACY_RETENTION]" where="the shop owner's own policy: how long order records are kept" />
      <h2>Contact</h2>
      {info.businessEmail ? (
        <p>Email <a className="text-leaf underline" href={`mailto:${info.businessEmail}`}>{info.businessEmail}</a> about your information.</p>
      ) : (
        <Placeholder tag="[BUSINESS_EMAIL]" where="Admin → Shop settings → Business email" />
      )}
    </PolicyPage>
  );
}
