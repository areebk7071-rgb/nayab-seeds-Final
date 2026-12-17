import type { Metadata } from "next";
import OrderConfirmation from "@/components/OrderConfirmation";
import { getEnv } from "@/lib/server/context";
import { getPublicSettings } from "@/lib/server/settings";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Order received — Nayab Seeds", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string | string[] }>;
}) {
  const sp = await searchParams;
  const order = Array.isArray(sp.order) ? sp.order[0] : sp.order;
  const settings = await getPublicSettings(getEnv().DB);
  return (
    <OrderConfirmation
      order={order ?? null}
      bank={settings.bank}
      whatsappNumber={settings.whatsappNumber ?? site.whatsappNumber}
    />
  );
}
