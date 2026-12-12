import { listCatalogCategories } from "@/lib/server/catalog";
import { getEnv, json } from "@/lib/server/context";

export async function GET() {
  return json({ ok: true, categories: await listCatalogCategories(getEnv().DB) });
}
