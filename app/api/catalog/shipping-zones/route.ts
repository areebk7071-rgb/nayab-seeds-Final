import { listCatalogZones } from "@/lib/server/catalog";
import { getEnv, json } from "@/lib/server/context";

export async function GET() {
  return json({ ok: true, zones: await listCatalogZones(getEnv().DB) });
}
