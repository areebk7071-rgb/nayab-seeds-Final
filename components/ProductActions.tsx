"use client";

import { useState } from "react";
import { useCart, type CartProduct } from "@/context/CartContext";
import { useRouter } from "next/navigation";

export default function ProductActions({ product }: { product: CartProduct }) {
  const { addToCart, lines } = useCart();
  const [added, setAdded] = useState(false);
  const router = useRouter();

  const inCart = lines.find((l) => l.product.id === product.id)?.quantity ?? 0;
  const soldOut = product.available <= 0;
  const maxedOut = !soldOut && inCart >= product.available;

  function handleAdd() {
    addToCart(product, 1);
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  }

  if (soldOut) {
    return (
      <button
        disabled
        className="bg-soil/10 text-soil/50 px-6 py-3 rounded cursor-not-allowed"
      >
        Sold out
      </button>
    );
  }

  return (
    <div>
      <div className="flex gap-3">
        <button
          onClick={handleAdd}
          disabled={maxedOut}
          className="bg-leaf text-cream px-6 py-3 rounded hover:bg-leaf/90 transition-colors disabled:opacity-50"
        >
          {added ? "Added" : "Add to cart"}
        </button>
        <button
          onClick={() => {
            if (!maxedOut) addToCart(product, 1);
            router.push("/checkout");
          }}
          className="border border-soil/20 text-soil px-6 py-3 rounded hover:bg-soil/5 transition-colors"
        >
          Buy now
        </button>
      </div>
      {maxedOut && (
        <p className="mt-3 text-sm text-soil/60">
          You have all {product.available} available in your cart.
        </p>
      )}
    </div>
  );
}
