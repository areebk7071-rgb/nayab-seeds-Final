import type { Metadata } from "next";
import { PolicyPage, Placeholder } from "@/components/PolicyPage";
import { getEnv } from "@/lib/server/context";
import { getShopInfo } from "@/lib/server/settings";

export const metadata: Metadata = { title: "Returns and refunds — Nayab Seeds" };
export const dynamic = "force-dynamic";

export default async function ReturnsPage() {
  const info = await getShopInfo(getEnv().DB);
  return (
    <PolicyPage title="Returns and refunds">
      {info.returnPolicy ? (
        <p className="whitespace-pre-line">{info.returnPolicy}</p>
      ) : (
        <Placeholder tag="[RETURN_POLICY]" where="Admin → Shop settings → Return and refund policy" />
      )}
      <h2>Order problems</h2>
      {info.businessEmail ? (
        <p>Contact us at <a className="text-leaf underline" href={`mailto:${info.businessEmail}`}>{info.businessEmail}</a> or on WhatsApp and quote your order number.</p>
      ) : (
        <p>Message us on WhatsApp and quote your order number.</p>
      )}
    </PolicyPage>
  );
}
