"use client";

import ImageUpload from "@/components/admin/ImageUpload";
import { useCallback, useEffect, useState } from "react";
import { api, explain, money } from "@/lib/adminUi";
import { btnPlain, btnPrimary, Card, input, Labeled, Notice } from "@/components/admin/ui";

type P = {
  id: string; name: string; description: string | null; category_id: string | null; category: string | null;
  image_url: string | null; price_pkr: number; stock_on_hand: number; stock_reserved: number;
  is_active: number; low_stock_threshold: number; low_stock: number;
};
type Cat = { id: string; name: string };

export default function ProductsPage() {
  const [products, setProducts] = useState<P[] | null>(null);
  const [cats, setCats] = useState<Cat[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  const load = useCallback(async () => {
    const [p, c] = await Promise.all([
      api<{ products: P[] }>("/api/admin/products"),
      api<{ categories: Cat[] }>("/api/admin/categories"),
    ]);
    if (p.ok) setProducts(p.data.products); else setMsg({ kind: "error", text: explain(p.error) });
    if (c.ok) setCats(c.data.categories);
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl text-soil">Products</h1>
        <button className={btnPrimary} onClick={() => { setAdding((v) => !v); setOpenId(null); }}>
          {adding ? "Close" : "Add product"}
        </button>
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {adding && (
        <Card title="New product">
          <ProductForm cats={cats} onDone={(t) => { setAdding(false); setMsg({ kind: "ok", text: t }); load(); }} onError={(t) => setMsg({ kind: "error", text: t })} />
        </Card>
      )}
      {!products && !msg && <p className="text-soil/75">Loading…</p>}
      {products && products.length === 0 && <p className="text-soil/75">No products yet.</p>}
      {products && products.length > 0 && (
        <ul className="divide-y divide-soil/10 rounded border border-soil/10 bg-white/50">
          {products.map((p) => {
            const available = p.stock_on_hand - p.stock_reserved;
            return (
              <li key={p.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-soil">{p.name} {!p.is_active && <span className="ml-1 rounded bg-soil/10 px-2 py-0.5 text-xs">Hidden</span>}</p>
                    <p className="text-sm text-soil/75">{p.category ?? "No category"} · {money(p.price_pkr)}</p>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <span className={available <= 0 ? "text-red-700" : p.low_stock ? "text-clay" : "text-soil/80"}>
                      {available <= 0 ? "Sold out" : `${available} available`}
                      <span className="text-soil/70"> ({p.stock_on_hand} in stock, {p.stock_reserved} reserved)</span>
                    </span>
                    <button className={btnPlain} onClick={() => { setOpenId(openId === p.id ? null : p.id); setAdding(false); }}>
                      {openId === p.id ? "Close" : "Edit"}
                    </button>
                  </div>
                </div>
                {openId === p.id && (
                  <div className="mt-4 space-y-5 border-t border-soil/10 pt-4">
                    <ProductForm product={p} cats={cats} onDone={(t) => { setOpenId(null); setMsg({ kind: "ok", text: t }); load(); }} onError={(t) => setMsg({ kind: "error", text: t })} />
                    <StockForm product={p} onDone={(t) => { setMsg({ kind: "ok", text: t }); load(); }} onError={(t) => setMsg({ kind: "error", text: t })} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ProductForm({ product, cats, onDone, onError }: { product?: P; cats: Cat[]; onDone: (t: string) => void; onError: (t: string) => void }) {
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [categoryId, setCategoryId] = useState(product?.category_id ?? "");
  const [price, setPrice] = useState(String(product?.price_pkr ?? ""));
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? "");
  const [low, setLow] = useState(String(product?.low_stock_threshold ?? 5));
  const [active, setActive] = useState(product ? Boolean(product.is_active) : true);
  const [stock, setStock] = useState("0");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const common = {
      name, description: description.trim() || null, categoryId: categoryId || null,
      price: price.trim() === "" ? NaN : Number(price), imageUrl: imageUrl.trim() || null,
      lowStockThreshold: Number(low), isActive: active,
    };
    const r = product
      ? await api(`/api/admin/products/${product.id}`, { method: "PATCH", body: common })
      : await api("/api/admin/products", { method: "POST", body: { ...common, stock: Number(stock) } });
    setBusy(false);
    if (r.ok) onDone(product ? "Product saved." : "Product added."); else onError(explain(r.error));
  }

  return (
    <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
      <Labeled label="Name"><input required value={name} maxLength={200} onChange={(e) => setName(e.target.value)} className={input} /></Labeled>
      <Labeled label="Price (Rs)"><input required inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className={input} /></Labeled>
      <Labeled label="Category">
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={input}>
          <option value="">No category</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Labeled>
      <ImageUpload value={imageUrl} onChange={setImageUrl} label="Product photo" />
      <Labeled label="Or paste an image link" hint="Starts with https://. Uploading a photo is easier."><input value={imageUrl.startsWith("/img/") ? "" : imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder={imageUrl.startsWith("/img/") ? "Using the uploaded photo" : ""} className={input} /></Labeled>
      <div className="sm:col-span-2">
        <Labeled label="Description"><textarea rows={3} value={description} maxLength={5000} onChange={(e) => setDescription(e.target.value)} className={input} /></Labeled>
      </div>
      <Labeled label="Warn me when available stock is at or below"><input inputMode="numeric" value={low} onChange={(e) => setLow(e.target.value)} className={input} /></Labeled>
      {!product && <Labeled label="Starting stock"><input inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} className={input} /></Labeled>}
      <label className="flex items-center gap-2 text-sm text-soil sm:col-span-2">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Show in the shop
      </label>
      <div className="sm:col-span-2"><button disabled={busy} className={btnPrimary}>{busy ? "Saving…" : product ? "Save changes" : "Add product"}</button></div>
    </form>
  );
}

function StockForm({ product, onDone, onError }: { product: P; onDone: (t: string) => void; onError: (t: string) => void }) {
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api("/api/admin/stock", { method: "POST", body: { productId: product.id, delta: Number(delta), reason } });
    setBusy(false);
    if (r.ok) { setDelta(""); setReason(""); onDone("Stock updated."); } else onError(explain(r.error));
  }
  return (
    <form onSubmit={save} className="grid gap-4 rounded border border-soil/10 p-4 sm:grid-cols-3">
      <p className="text-sm text-soil/70 sm:col-span-3">
        Change stock: use a plus number when stock arrives, a minus number for damaged or lost seeds. Every change is recorded with your reason.
      </p>
      <Labeled label="Change by (e.g. 50 or -3)"><input required inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} className={input} /></Labeled>
      <Labeled label="Reason"><input required value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} className={input} /></Labeled>
      <div className="flex items-end"><button disabled={busy} className={btnPlain}>{busy ? "Saving…" : "Update stock"}</button></div>
    </form>
  );
}
