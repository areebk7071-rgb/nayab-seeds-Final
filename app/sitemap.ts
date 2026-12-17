import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getEnv } from "@/lib/server/context";
import { isPublicHost, site } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isPublicHost((await headers()).get("host"))) return [];
  const { results } = await getEnv()
    .DB.prepare("SELECT id, updated_at FROM products WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1000")
    .all<{ id: string; updated_at: string }>();
  const pages = ["", "/shipping", "/returns", "/privacy", "/terms", "/contact"].map((p) => ({ url: `${site.url}${p}` }));
  return [
    ...pages,
    ...results.map((r) => ({ url: `${site.url}/product/${encodeURIComponent(r.id)}`, lastModified: r.updated_at })),
  ];
}
