import type { ReactNode } from "react";

export const input = "w-full border border-soil/20 rounded px-3 py-2 bg-white/70 text-sm";
export const btn = "rounded px-4 py-2 text-sm transition-colors disabled:opacity-50";
export const btnPrimary = `${btn} bg-leaf text-cream hover:bg-leaf/90`;
export const btnPlain = `${btn} border border-soil/25 text-soil hover:bg-soil/5`;
export const btnDanger = `${btn} border border-red-700/50 text-red-800 hover:bg-red-50`;

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded border border-soil/10 bg-white/50 p-4 sm:p-5">
      {title && <h2 className="font-display text-xl text-soil mb-3">{title}</h2>}
      {children}
    </section>
  );
}

export function Notice({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`text-sm ${kind === "error" ? "text-red-700" : "text-leaf"}`}>
      {children}
    </p>
  );
}

export function Labeled({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-sm text-soil/70 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-soil/70 mt-1">{hint}</span>}
    </label>
  );
}
