import type { Metadata } from "next";
import CheckoutForm from "@/components/CheckoutForm";
import { listCatalogZones } from "@/lib/server/catalog";
import { getEnv } from "@/lib/server/context";
import { getPublicSettings } from "@/lib/server/settings";

export const metadata: Metadata = { title: "Checkout — Nayab Seeds", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const db = getEnv().DB;
  const [zones, settings] = await Promise.all([listCatalogZones(db), getPublicSettings(db)]);
  return (
    <CheckoutForm
      zones={zones}
      turnstileSiteKey={settings.turnstileSiteKey}
      bankAvailable={settings.bank !== null}
    />
  );
}
