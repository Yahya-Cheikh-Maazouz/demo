import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Disclosure({ title, children, compact = false }: { title: ReactNode; children: ReactNode; compact?: boolean }) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-surface shadow-card">
      <h2 className={cn("flex items-center gap-2 font-bold text-ink", compact ? "min-h-9 px-3 py-1.5 text-sm" : "min-h-12 px-4 py-3")}>
        {title}
      </h2>
      <div className={cn("min-w-0 border-t border-line", compact ? "p-2" : "p-3 sm:p-4")}>{children}</div>
    </section>
  );
}
