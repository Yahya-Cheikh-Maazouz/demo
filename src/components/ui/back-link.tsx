import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Consistent, visible return action for secondary staff pages. */
export function BackLink({ children, className, ...props }: ComponentProps<typeof Link> & { children: ReactNode }) {
  return (
    <Link
      {...props}
      className={cn(
        "group mb-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3.5 text-sm font-bold text-ink shadow-sm transition-[background-color,border-color,color,box-shadow] hover:border-brand/40 hover:bg-brand-soft hover:text-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 print:hidden",
        className,
      )}
    >
      <ArrowLeft className="size-4 shrink-0 transition-transform group-hover:-translate-x-0.5" aria-hidden />
      {children}
    </Link>
  );
}
