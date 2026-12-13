import { notFound } from "next/navigation";
import ProductActions from "@/components/ProductActions";
import { getCatalogProduct } from "@/lib/server/catalog";
import { getEnv } from "@/lib/server/context";

// Stock changes with every order, so never serve a cached page.
export const dynamic = "force-dynamic";

const LOW_STOCK_NOTICE_AT = 5;

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = await getCatalogProduct(getEnv().DB, id);
  if (!product) return notFound();

  return (
    <div className="px-6 py-10 max-w-3xl mx-auto grid md:grid-cols-2 gap-10">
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
  );
}
