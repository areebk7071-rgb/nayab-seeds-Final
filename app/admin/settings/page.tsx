"use client";

import { useCallback, useEffect, useState } from "react";
import { api, explain, money } from "@/lib/adminUi";
import { btnPlain, btnPrimary, Card, input, Labeled, Notice } from "@/components/admin/ui";

type Zone = { id: string; name: string; fee_pkr: number; free_shipping_over_pkr: number | null; delivery_estimate: string | null; is_active: number };
type Cat = { id: string; name: string; sort_order: number };
const LONG = new Set(["return_policy", "business_address", "bank_instructions"]);
const FIELDS: [string, string, string?][] = [
  ["whatsapp_number", "WhatsApp number", "Digits only, with country code, like 923001234567"],
  ["bank_name", "Bank name"],
  ["bank_account_title", "Account title"],
  ["bank_account_number", "Account number / IBAN"],
  ["bank_instructions", "Extra payment instructions (optional)"],
  ["business_email", "Business email", "Shown on the Contact and Privacy pages"],
  ["business_address", "Business address", "Shown on the Contact page"],
  ["return_policy", "Return and refund policy", "Your own wording. Shown on the Returns page"],
  ["turnstile_site_key", "Bot-check Site Key", "Public key from Cloudflare Turnstile"],
];

export default function SettingsPage() {
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const ok = (t: string) => setMsg({ kind: "ok", text: t });
  const bad = (c: string) => setMsg({ kind: "error", text: explain(c) });
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl text-soil">Shop settings</h1>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <Details ok={ok} bad={bad} />
      <Zones ok={ok} bad={bad} />
      <Categories ok={ok} bad={bad} />
    </div>
  );
}
type CB = { ok: (t: string) => void; bad: (c: string) => void };

function Details({ ok, bad }: CB) {
  const [v, setV] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ settings: Record<string, string> }>("/api/admin/settings").then((r) => (r.ok ? setV(r.data.settings) : bad(r.error))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <p className="text-soil/75">Loading…</p>;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api("/api/admin/settings", { method: "PATCH", body: v });
    setBusy(false);
    r.ok ? ok("Shop details saved.") : bad(r.error);
  }
  return (
    <Card title="Contact and bank details">
      <p className="mb-3 text-sm text-soil/75">Bank transfer is offered at checkout only when bank name, account title and account number are all filled in with real details. Leave a field empty to clear it.</p>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map(([k, label, hint]) => (
          <Labeled key={k} label={label} hint={hint}>
            {LONG.has(k) ? (
              <textarea rows={k === "return_policy" ? 6 : 2} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={input} />
            ) : (
              <input value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={input} />
            )}
          </Labeled>
        ))}
        <div className="sm:col-span-2"><button disabled={busy} className={btnPrimary}>{busy ? "Saving…" : "Save details"}</button></div>
      </form>
    </Card>
  );
}

function Zones({ ok, bad }: CB) {
  const [zones, setZones] = useState<Zone[] | null>(null);
  const load = useCallback(async () => { const r = await api<{ zones: Zone[] }>("/api/admin/shipping-zones"); r.ok ? setZones(r.data.zones) : bad(r.error); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return (
    <Card title="Delivery areas and fees">
      <p className="mb-3 text-sm text-soil/75">Customers pick one of these at checkout. Prices here are what they are charged, so enter your real rates.</p>
      {zones?.length === 0 && <p className="mb-3 text-sm text-soil/75">No delivery areas yet. Add one below.</p>}
      <ul className="space-y-3">
        {zones?.map((z) => <ZoneRow key={z.id} zone={z} ok={(t) => { ok(t); load(); }} bad={bad} />)}
      </ul>
      <div className="mt-5 border-t border-soil/10 pt-4">
        <p className="mb-2 text-sm text-soil/70">Add a delivery area</p>
        <ul><ZoneRow ok={(t) => { ok(t); load(); }} bad={bad} /></ul>
      </div>
    </Card>
  );
}

function ZoneRow({ zone, ok, bad }: { zone?: Zone } & CB) {
  const [name, setName] = useState(zone?.name ?? "");
  const [fee, setFee] = useState(zone ? String(zone.fee_pkr) : "");
  const [freeOver, setFreeOver] = useState(zone?.free_shipping_over_pkr != null ? String(zone.free_shipping_over_pkr) : "");
  const [estimate, setEstimate] = useState(zone?.delivery_estimate ?? "");
  const [active, setActive] = useState(zone ? Boolean(zone.is_active) : true);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = { name, fee: fee.trim() === "" ? NaN : Number(fee), freeOver: freeOver.trim() === "" ? null : Number(freeOver), estimate: estimate.trim() || null, isActive: active };
    const r = zone ? await api(`/api/admin/shipping-zones/${zone.id}`, { method: "PATCH", body }) : await api("/api/admin/shipping-zones", { method: "POST", body });
    setBusy(false);
    if (r.ok) { if (!zone) { setName(""); setFee(""); setFreeOver(""); setEstimate(""); } ok(zone ? "Delivery area saved." : "Delivery area added."); } else bad(r.error);
  }
  return (
    <li className="list-none">
      <form onSubmit={save} className="grid gap-3 rounded border border-soil/10 p-3 sm:grid-cols-6">
        <div className="sm:col-span-2"><Labeled label="Area name"><input required value={name} onChange={(e) => setName(e.target.value)} className={input} /></Labeled></div>
        <Labeled label="Fee (Rs)"><input required inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} className={input} /></Labeled>
        <Labeled label="Free over (Rs)" hint="Empty = never free"><input inputMode="numeric" value={freeOver} onChange={(e) => setFreeOver(e.target.value)} className={input} /></Labeled>
        <div className="sm:col-span-2"><Labeled label="Delivery time"><input value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="e.g. 2–3 days" className={input} /></Labeled></div>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-6">
          {zone && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Offer this area</label>}
          <button disabled={busy} className={zone ? btnPlain : btnPrimary}>{busy ? "Saving…" : zone ? "Save" : "Add area"}</button>
          {zone && <span className="text-xs text-soil/70">Currently {money(zone.fee_pkr)}</span>}
        </div>
      </form>
    </li>
  );
}

function Categories({ ok, bad }: CB) {
  const [cats, setCats] = useState<Cat[] | null>(null);
  const [name, setName] = useState("");
  const load = useCallback(async () => { const r = await api<{ categories: Cat[] }>("/api/admin/categories"); r.ok ? setCats(r.data.categories) : bad(r.error); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const r = await api("/api/admin/categories", { method: "POST", body: { name } });
    if (r.ok) { setName(""); ok("Category added."); load(); } else bad(r.error);
  }
  return (
    <Card title="Categories">
      <ul className="mb-4 space-y-2">{cats?.map((c) => <CatRow key={c.id} cat={c} ok={(t) => { ok(t); load(); }} bad={bad} />)}</ul>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <Labeled label="New category"><input required value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={input} /></Labeled>
        <button className={btnPrimary}>Add</button>
      </form>
    </Card>
  );
}
function CatRow({ cat, ok, bad }: { cat: Cat } & CB) {
  const [name, setName] = useState(cat.name);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = await api(`/api/admin/categories/${cat.id}`, { method: "PATCH", body: { name } });
    r.ok ? ok("Category renamed.") : bad(r.error);
  }
  return (
    <li className="list-none">
      <form onSubmit={save} className="flex gap-2">
        <input aria-label="Category name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={input} />
        <button className={btnPlain} disabled={name.trim() === cat.name}>Rename</button>
      </form>
    </li>
  );
}
