import { getCatalogProduct } from "@/lib/server/catalog";
import { getEnv, json } from "@/lib/server/context";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getCatalogProduct(getEnv().DB, id);
  return product ? json({ ok: true, product }) : json({ ok: false, error: "not_found" }, 404);
}
