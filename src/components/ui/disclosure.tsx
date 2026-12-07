import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export function Disclosure({ title, children, open }: { title: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group/disclosure min-w-0 rounded-2xl border border-line bg-surface shadow-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-3 font-bold text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-brand group-open/disclosure:rotate-90" />
        {title}
      </summary>
      <div className="min-w-0 border-t border-line p-3 sm:p-4">{children}</div>
    </details>
  );
}
