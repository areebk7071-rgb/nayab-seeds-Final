import type { Metadata } from "next";
import TrackForm from "@/components/TrackForm";
import { getEnv } from "@/lib/server/context";
import { getPublicSettings } from "@/lib/server/settings";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Track your order — Nayab Seeds", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function TrackPage() {
  const s = await getPublicSettings(getEnv().DB);
  return <TrackForm whatsappNumber={s.whatsappNumber ?? site.whatsappNumber} />;
}
