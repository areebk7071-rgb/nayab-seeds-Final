import type { Metadata } from "next";
import Link from "next/link";

// Admin pages are never indexed. Access to them is controlled by Cloudflare
// Access and the server checks every request again.
export const metadata: Metadata = { title: "Admin — Nayab Seeds", robots: { index: false, follow: false } };

const links = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/reviews", label: "Reviews" },
  { href: "/admin/coupons", label: "Discount codes" },
  { href: "/admin/settings", label: "Shop settings" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <nav aria-label="Admin" className="mb-8 flex flex-wrap gap-x-6 gap-y-2 border-b border-soil/10 pb-3 text-sm">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="text-soil/80 hover:text-leaf">
            {l.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
