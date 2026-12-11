import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("min-w-0 rounded-3xl border border-line/80 bg-surface shadow-card", className)} {...props} />;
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
    <div className={cn("flex flex-wrap items-start justify-between gap-3", compact ? "px-3 pt-2" : "px-5 pt-5", className)}>
      <div className="flex min-w-0 flex-1 basis-48 items-start gap-3">
        {icon && (
          <span className={cn("mt-0.5 flex shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand", compact ? "size-7" : "size-9")}>
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <Heading className={cn("tracking-[-0.01em] text-ink", compact ? "text-sm leading-tight font-semibold" : "text-base font-bold")}>{title}</Heading>
          {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className, compact = false, disclosure, children, ...props }: ComponentProps<"div"> & { compact?: boolean; disclosure?: string }) {
  if (disclosure) return (
    <div className={cn(compact ? "px-3 py-1.5" : "px-4 py-3", className)} {...props}>
      <details data-card-details className="group/card-details">
        <summary className={cn("cursor-pointer rounded-lg text-sm font-semibold text-brand focus-visible:outline-2 focus-visible:outline-brand", compact ? "min-h-8 py-1.5" : "min-h-11 py-3")}>
          {disclosure}
        </summary>
        <div className="min-w-0 border-t border-line pt-3">{children}</div>
      </details>
    </div>
  );
  return <div className={cn(compact ? "px-3 py-1.5" : "px-5 py-5", className)} {...props}>{children}</div>;
}
