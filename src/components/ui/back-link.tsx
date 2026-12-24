import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Return action of the secondary pages: a round chevron and the name of the page it leads to. On a computer it sits in the top bar (globals.css, [data-back-link]). */
export function BackLink({ children, className, ...props }: ComponentProps<typeof Link> & { children: ReactNode }) {
  return (
    <Link
      {...props}
      data-back-link=""
      className={cn(
        "group mb-2 inline-flex min-h-(--button-height) items-center gap-2 rounded-full pr-2 text-[13px] font-medium text-ink-muted transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/20 print:hidden",
        className,
      )}
    >
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand transition-colors group-hover:bg-brand group-hover:text-on-brand">
        <ChevronLeft className="size-3.5 transition-transform group-hover:-translate-x-px" aria-hidden />
      </span>
      {children}
    </Link>
  );
}
