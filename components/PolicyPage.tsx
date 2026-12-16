import type { ReactNode } from "react";

export function PolicyPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="mb-6 font-display text-3xl text-soil">{title}</h1>
      <div className="space-y-4 leading-relaxed text-soil/80 [&_h2]:mt-8 [&_h2]:font-display [&_h2]:text-xl [&_h2]:text-soil [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
        {children}
      </div>
    </article>
  );
}

// Shown wherever the shop owner has not yet entered real information. We never
// make up business details, policies or contact data.
export function Placeholder({ tag, where }: { tag: string; where: string }) {
  return (
    <p className="rounded border border-clay/40 bg-clay/10 p-3 text-sm text-soil" data-placeholder={tag}>
      <strong>{tag}</strong> — not filled in yet. Shop owner: add it under {where}.
    </p>
  );
}
