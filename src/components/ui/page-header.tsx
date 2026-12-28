import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** The page's only <h1>, with an optional eyebrow label above it. On a computer it moves up into the top bar (globals.css, [data-bar-title]). Actions wrap under the title on mobile. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between lg:mb-3", className)}>
      <div data-bar-lead="" className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 data-bar-title="" className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-4xl staff:lg:text-[1.5rem]">{title}</h1>
        {description && <p className="mt-2 text-base text-ink-muted staff:lg:mt-1 staff:lg:text-sm">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 sm:max-w-[65%] sm:shrink-0">{actions}</div>}
    </div>
  );
}
