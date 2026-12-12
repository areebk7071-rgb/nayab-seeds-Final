import { listCatalog } from "@/lib/server/catalog";
import { getEnv, json } from "@/lib/server/context";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const products = await listCatalog(getEnv().DB, {
    category: u.searchParams.get("category") ?? undefined,
    q: u.searchParams.get("q") ?? undefined,
  });
  return json({ ok: true, products });
}
