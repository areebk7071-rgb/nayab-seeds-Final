import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProductActions from "@/components/ProductActions";
import { getCatalogProduct } from "@/lib/server/catalog";
import ReviewForm from "@/components/ReviewForm";
import { getEnv } from "@/lib/server/context";
import { approvedReviews } from "@/lib/server/reviews";
import { getPublicSettings } from "@/lib/server/settings";
import { jsonLd, shortText } from "@/lib/seo";
import { site } from "@/lib/site";

// Stock changes with every order, so never serve a cached page.
export const dynamic = "force-dynamic";

const LOW_STOCK_NOTICE_AT = 5;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = await getCatalogProduct(getEnv().DB, id);
  if (!p) return { title: "Seed not found — Nayab Seeds", robots: { index: false, follow: false } };
  const description = shortText(p.description) ?? `${p.name} from Nayab Seeds, a rare and heirloom seed shop in Pakistan.`;
  return {
    title: `${p.name} — Nayab Seeds`,
    description,
    alternates: { canonical: `/product/${encodeURIComponent(p.id)}` },
    openGraph: { title: p.name, description, type: "website", ...(p.imageUrl ? { images: [p.imageUrl] } : {}) },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const db = getEnv().DB;
  const product = await getCatalogProduct(db, id);
  if (!product) return notFound();
  const [rv, settings] = await Promise.all([approvedReviews(db, product.id), getPublicSettings(db)]);

  const url = `${site.url}/product/${encodeURIComponent(product.id)}`;
  const productData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    ...(product.description ? { description: product.description } : {}),
    ...(product.imageUrl ? { image: new URL(product.imageUrl, site.url).toString() } : {}),
    sku: product.id,
    brand: { "@type": "Brand", name: site.name },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "PKR",
      price: product.price,
      availability: product.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
    ...(rv.count > 0
      ? {
          aggregateRating: { "@type": "AggregateRating", ratingValue: rv.average, reviewCount: rv.count },
          review: rv.reviews.slice(0, 5).map((r) => ({
            "@type": "Review",
            author: { "@type": "Person", name: r.author_name },
            reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
            reviewBody: r.body,
            datePublished: r.created_at.slice(0, 10),
          })),
        }
      : {}),
  };

  return (
    <div className="px-6 py-10 max-w-3xl mx-auto">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(productData) }} />
    <div className="grid md:grid-cols-2 gap-10">
      <div className="aspect-square bg-cream border border-soil/10 rounded overflow-hidden">
        {product.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.imageUrl}
            alt={product.name}
            className="w-full h-full object-cover"
          />
        )}
      </div>
      <div>
        <h1 className="font-display text-3xl text-soil mb-2">
          {product.name}
        </h1>
        <p className="text-clay text-xl mb-4">
          Rs {product.price.toLocaleString("en-PK")}
        </p>
        <p className="text-soil/70 mb-4 whitespace-pre-line">
          {product.description}
        </p>
        {!product.inStock ? (
          <p className="mb-6 text-soil/75">Sold out</p>
        ) : product.available <= LOW_STOCK_NOTICE_AT ? (
          <p className="mb-6 text-sm text-clay">
            Only {product.available} left
          </p>
        ) : (
          <div className="mb-6" />
        )}
        <ProductActions
          product={{
            id: product.id,
            name: product.name,
            price: product.price,
            image_url: product.imageUrl,
            available: product.available,
          }}
        />
      </div>
    </div>

    <section aria-labelledby="reviews-h" className="mt-12 border-t border-soil/10 pt-8">
      <h2 id="reviews-h" className="font-display text-2xl text-soil mb-1">Reviews</h2>
      {rv.count > 0 ? (
        <p className="mb-4 text-sm text-soil/70">
          <span className="text-clay" aria-hidden="true">{"★".repeat(Math.round(rv.average ?? 0))}</span>{" "}
          {rv.average} out of 5 · {rv.count} review{rv.count > 1 ? "s" : ""}
        </p>
      ) : (
        <p className="mb-4 text-sm text-soil/75">No reviews yet.</p>
      )}
      <ul className="mb-8 space-y-4">
        {rv.reviews.map((r, i) => (
          <li key={i} className="border-b border-soil/10 pb-4">
            <p className="text-sm">
              <span className="text-clay" role="img" aria-label={`${r.rating} out of 5 stars`}>{"★".repeat(r.rating)}</span>{" "}
              <strong className="text-soil">{r.author_name}</strong>
            </p>
            <p className="mt-1 whitespace-pre-line text-soil/80">{r.body}</p>
          </li>
        ))}
      </ul>
      <h3 className="font-display text-xl text-soil mb-3">Write a review</h3>
      <ReviewForm productId={product.id} turnstileSiteKey={settings.turnstileSiteKey} />
    </section>
    </div>
  );
}
