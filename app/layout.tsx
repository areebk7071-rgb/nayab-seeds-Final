import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { CartProvider } from "@/context/CartContext";
import AnnouncementBar from "@/components/AnnouncementBar";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { isPublicHost, site } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const indexable = isPublicHost((await headers()).get("host"));
  return {
    metadataBase: new URL(site.url),
    title: "Nayab Seeds — Rare & Heirloom Seeds",
    description: "Rare and heirloom seed varieties for urban gardeners in Pakistan.",
    openGraph: { siteName: site.name, type: "website", locale: "en_PK" },
    // Only the real shop address may be indexed.
    robots: indexable ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="font-body min-h-screen flex flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-leaf focus:px-4 focus:py-2 focus:text-cream"
        >
          Skip to main content
        </a>
        <CartProvider>
          <AnnouncementBar />
          <SiteHeader />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">{children}</main>
          <SiteFooter />
        </CartProvider>
      </body>
    </html>
  );
}
