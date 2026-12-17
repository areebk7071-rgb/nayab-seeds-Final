import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { isPublicHost, site } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host");
  // Preview and test addresses must never appear in search results.
  if (!isPublicHost(host)) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/checkout", "/track"] },
    sitemap: `${site.url}/sitemap.xml`,
  };
}
