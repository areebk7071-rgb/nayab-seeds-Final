import type { Metadata } from "next";
import { PolicyPage, Placeholder } from "@/components/PolicyPage";
import { listCatalogZones } from "@/lib/server/catalog";
import { getEnv } from "@/lib/server/context";
import { getShopInfo } from "@/lib/server/settings";
import { whatsappLink } from "@/lib/site";

export const metadata: Metadata = { title: "Shipping and delivery — Nayab Seeds" };
export const dynamic = "force-dynamic";

const money = (n: number) => `Rs ${n.toLocaleString("en-PK")}`;

export default async function ShippingPage() {
  const db = getEnv().DB;
  const [zones, info] = await Promise.all([listCatalogZones(db), getShopInfo(db)]);
  return (
    <PolicyPage title="Shipping and delivery">
      <p>We deliver across Pakistan. Delivery fees are fixed by delivery area and are shown at checkout before you place your order.</p>
      <h2>Fees and delivery times</h2>
      {zones.length === 0 ? (
        <Placeholder tag="[CONFIGURE_IN_ADMIN]" where="Admin → Shop settings → Delivery areas and fees" />
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Delivery fees and times">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-soil/10 text-soil/75">
                <th className="py-2 pr-4 font-normal">Delivery area</th>
                <th className="py-2 pr-4 font-normal">Fee</th>
                <th className="py-2 pr-4 font-normal">Free delivery</th>
                <th className="py-2 font-normal">Delivery time</th>
              </tr>
            </thead>
            <tbody>
              {zones.map((z) => (
                <tr key={z.id} className="border-b border-soil/5 align-top">
                  <td className="py-2 pr-4">{z.name}</td>
                  <td className="py-2 pr-4">{money(z.fee)}</td>
                  <td className="py-2 pr-4">{z.freeOver != null ? `On orders of ${money(z.freeOver)} or more` : "—"}</td>
                  <td className="py-2">{z.estimate && !/^\s*\[.*\]\s*$/.test(z.estimate) ? z.estimate : <span data-placeholder="[CONFIGURE_BY_ZONE]">[CONFIGURE_BY_ZONE]</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>How an order moves</h2>
      <ul>
        <li>After you order, we check it by hand and confirm it with you before anything ships.</li>
        <li>Seeds in your order are set aside for you while we check it. If we cannot confirm it, they go back on the shelf.</li>
        <li>You can follow your order any time on the <a className="text-leaf underline" href="/track">Track order</a> page with your order number and mobile number.</li>
      </ul>
      <h2>Payment</h2>
      <p>You can pay cash on delivery{" "}or, when we have bank details set up, by bank transfer. For bank transfers we confirm your payment before dispatch.</p>
      <h2>Questions</h2>
      <p>
        {info.whatsappNumber ? (
          <>Message us on <a className="text-leaf underline" href={whatsappLink("Hi Nayab Seeds, I have a question about delivery.")}>WhatsApp</a>.</>
        ) : (
          <>Message us on WhatsApp from the Contact page.</>
        )}
      </p>
    </PolicyPage>
  );
}
