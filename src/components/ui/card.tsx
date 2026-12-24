import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("min-w-0 rounded-(--card-radius) border border-line/80 bg-surface shadow-card", className)} {...props} />;
}

type CardHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** Heading level, so pages keep a sequential outline. */
  as?: "h2" | "h3";
  icon?: ReactNode;
  className?: string;
  compact?: boolean;
};

export function CardHeader({ title, description, action, as: Heading = "h2", icon, className, compact = false }: CardHeaderProps) {
  return (
    <div
      data-card-header=""
      className={cn(
        "flex flex-wrap justify-between",
        // Compact: the dashboard's header band (tinted strip, solid icon chip), as in tableau-de-bord/card-header.
        compact ? "items-center gap-2 rounded-t-[inherit] border-b border-line bg-subtle/70 px-3 py-1.5" : "items-start gap-2.5 px-(--card-padding) pt-(--card-padding)",
        className,
      )}
    >
      <div className={cn("flex min-w-0 flex-1 basis-48", compact ? "items-center gap-2" : "items-start gap-3")}>
        {icon && (
          <span
            data-card-icon=""
            className={cn(
              "flex shrink-0 items-center justify-center",
              compact ? "size-6 rounded-md bg-brand text-on-brand shadow-sm *:size-3.5" : "mt-0.5 size-9 rounded-xl bg-brand-soft text-brand",
            )}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <Heading className={cn("tracking-[-0.01em] text-ink", compact ? "text-sm leading-tight font-semibold" : "text-base font-bold")}>{title}</Heading>
          {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
        </div>
      </div>
      {action && <div data-card-action="" className="flex max-w-full shrink-0 items-center">{action}</div>}
    </div>
  );
}

export function CardBody({ className, compact = false, disclosure, children, ...props }: ComponentProps<"div"> & { compact?: boolean; disclosure?: string }) {
  if (disclosure) return (
    <div className={cn(compact ? "px-3 py-1.5" : "px-(--card-padding) py-2", className)} {...props}>
      <details data-card-details className="group/card-details">
        <summary className={cn("cursor-pointer rounded-lg text-sm font-semibold text-brand focus-visible:outline-2 focus-visible:outline-brand", compact ? "min-h-8 py-1.5" : "min-h-(--button-height) py-3")}>
          {disclosure}
        </summary>
        <div className="min-w-0 border-t border-line pt-3">{children}</div>
      </details>
    </div>
  );
  return <div className={cn(compact ? "px-3 py-1.5" : "px-(--card-padding) pt-2.5 pb-(--card-padding)", className)} {...props}>{children}</div>;
}
