import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

export function Disclosure({ title, children, open, compact = false }: { title: ReactNode; children: ReactNode; open?: boolean; compact?: boolean }) {
  return (
    <details open={open} className="group/disclosure min-w-0 rounded-2xl border border-line bg-surface shadow-card">
      <summary className={cn("flex cursor-pointer list-none items-center gap-2 rounded-2xl font-bold text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden", compact ? "min-h-11 px-3 py-2 text-sm" : "min-h-12 px-4 py-3")}>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-brand group-open/disclosure:rotate-90" />
        {title}
      </summary>
      <div className={cn("min-w-0 border-t border-line", compact ? "p-3" : "p-3 sm:p-4")}>{children}</div>
    </details>
  );
}
