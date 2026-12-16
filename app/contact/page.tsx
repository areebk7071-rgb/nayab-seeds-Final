import type { Metadata } from "next";
import { PolicyPage, Placeholder } from "@/components/PolicyPage";
import { getEnv } from "@/lib/server/context";
import { getShopInfo } from "@/lib/server/settings";
import { site, whatsappLink } from "@/lib/site";

export const metadata: Metadata = { title: "Contact — Nayab Seeds" };
export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const info = await getShopInfo(getEnv().DB);
  const wa = info.whatsappNumber ?? site.whatsappNumber;
  return (
    <PolicyPage title="Contact us">
      <p>The quickest way to reach us is WhatsApp.</p>
      <ul>
        <li>
          WhatsApp:{" "}
          <a className="text-leaf underline" target="_blank" rel="noopener noreferrer" href={info.whatsappNumber ? `https://wa.me/${wa}?text=${encodeURIComponent("Hi Nayab Seeds, I have a question.")}` : whatsappLink("Hi Nayab Seeds, I have a question.")}>
            message us
          </a>
        </li>
        <li>Instagram: <a className="text-leaf underline" target="_blank" rel="noopener noreferrer" href={site.instagramUrl}>{site.instagramHandle}</a></li>
        <li>TikTok: <a className="text-leaf underline" target="_blank" rel="noopener noreferrer" href={site.tiktokUrl}>{site.instagramHandle}</a></li>
      </ul>
      <h2>Email</h2>
      {info.businessEmail ? <p><a className="text-leaf underline" href={`mailto:${info.businessEmail}`}>{info.businessEmail}</a></p> : <Placeholder tag="[BUSINESS_EMAIL]" where="Admin → Shop settings → Business email" />}
      <h2>Address</h2>
      {info.businessAddress ? <p className="whitespace-pre-line">{info.businessAddress}</p> : <Placeholder tag="[BUSINESS_ADDRESS]" where="Admin → Shop settings → Business address" />}
    </PolicyPage>
  );
}
