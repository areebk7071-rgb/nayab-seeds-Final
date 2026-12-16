import { notFound } from "next/navigation";
import ProductActions from "@/components/ProductActions";
import { getCatalogProduct } from "@/lib/server/catalog";
import ReviewForm from "@/components/ReviewForm";
import { getEnv } from "@/lib/server/context";
import { approvedReviews } from "@/lib/server/reviews";
import { getPublicSettings } from "@/lib/server/settings";

// Stock changes with every order, so never serve a cached page.
export const dynamic = "force-dynamic";

const LOW_STOCK_NOTICE_AT = 5;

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

  return (
    <div className="px-6 py-10 max-w-3xl mx-auto">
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
          <p className="mb-6 text-soil/60">Sold out</p>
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
        <p className="mb-4 text-sm text-soil/60">No reviews yet.</p>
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
