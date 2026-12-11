import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";

// Pieces shared by the cards of the staff dashboard (« Tableau de bord gérant & secrétaire »,
// 6 Dec 2026): one card family — the Card of components/ui, an icon chip, a heavy title, an optional
// chip next to it (a count, « 7 jours », the year) and an optional action on the right.

/**
 * A dashboard card named by its heading.
 */
export function DashboardCard({ labelledBy, className, children }: { labelledBy: string; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={labelledBy} className="dashboard-card min-w-0">
      <Card className={cn("flex h-full flex-col", className)}>{children}</Card>
    </section>
  );
}

/** The frame of a card's skeleton (same Card, same height rules as DashboardCard). */
export function DashboardCardSkeleton({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className="dashboard-card min-w-0">
      <Card className={cn("flex h-full flex-col", className)}>{children}</Card>
    </div>
  );
}

type DashboardCardHeaderProps = {
  /** Id of the heading (the section's name). */
  id: string;
  icon: LucideIcon;
  title: ReactNode;
  href?: string;
  /** Small chip next to the title: a count, « 7 jours », the year. */
  chip?: ReactNode;
  /** Read after the chip by screen readers when the chip alone is not explicit (« 5 » → « alertes »). */
  chipLabel?: string;
  /** Right-hand link or button (« Finances → », a help button). */
  action?: ReactNode;
  as?: "h2" | "h3";
  className?: string;
};

export function DashboardCardHeader({ id, icon: Icon, title, href, chip, chipLabel, action, as: Heading = "h2", className }: DashboardCardHeaderProps) {
  return (
    <div className={cn("flex items-center gap-2 px-3 pt-2", className)}>
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
        <Icon className="size-3.5" strokeWidth={2.25} />
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <Heading id={id} className="text-sm leading-tight font-semibold tracking-[-0.02em] text-ink">
          {href ? <Link href={href} className="rounded-sm underline-offset-2 hover:underline focus-visible:underline">{title}</Link> : title}
        </Heading>
        {chip !== undefined && chip !== null && (
          <span className="rounded-full bg-subtle px-2 py-0.5 text-xs font-bold text-ink-muted tabular-nums">
            {chip}
            {chipLabel && <span className="sr-only"> {chipLabel}</span>}
          </span>
        )}
      </div>
      {action && <div className="-my-1 shrink-0">{action}</div>}
    </div>
  );
}

/** Same size as DashboardCardHeader. */
export function DashboardCardHeaderSkeleton({ titleWidth = "w-44", chip = false }: { titleWidth?: string; chip?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 pt-2">
      <Skeleton className="size-7 shrink-0 rounded-xl" />
      <Skeleton className={cn("h-4 max-w-full", titleWidth)} />
      {chip && <Skeleton className="h-5 w-9 rounded-full" />}
    </div>
  );
}

/** « — » for a figure that does not exist yet, read « non disponible » by screen readers. */
export function NotAvailable({ label = "non disponible" }: { label?: string }) {
  return (
    <>
      <span aria-hidden>—</span>
      <span className="sr-only">{label}</span>
    </>
  );
}
