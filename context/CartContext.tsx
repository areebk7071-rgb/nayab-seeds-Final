"use client";

import { createContext, useContext, useState, ReactNode } from "react";

// What the cart needs to know about a product. Prices here are only for
// display: the server recalculates every price and stock check at checkout.
export type CartProduct = {
  id: string;
  name: string;
  price: number;
  image_url: string | null;
  available: number;
};

type CartLine = {
  product: CartProduct;
  quantity: number;
};

type CartContextType = {
  lines: CartLine[];
  addToCart: (product: CartProduct, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  total: number;
};

const CartContext = createContext<CartContextType | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);

  function addToCart(product: CartProduct, quantity = 1) {
    // Never let the cart hold more than is available to buy.
    const cap = Math.max(product.available, 0);
    setLines((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        return prev.map((l) =>
          l.product.id === product.id
            ? { ...l, product, quantity: Math.min(l.quantity + quantity, cap) }
            : l
        );
      }
      if (cap <= 0) return prev;
      return [...prev, { product, quantity: Math.min(quantity, cap) }];
    });
  }

  function removeFromCart(productId: string) {
    setLines((prev) => prev.filter((l) => l.product.id !== productId));
  }

  function clearCart() {
    setLines([]);
  }

  const total = lines.reduce(
    (sum, line) => sum + line.product.price * line.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{ lines, addToCart, removeFromCart, clearCart, total }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within a CartProvider");
  return ctx;
}
