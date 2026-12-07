import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { percentOf } from "./chart-scale";

// Pieces of the dashboard's hand-made column charts: y-axis ticks, hairline gridlines and the
// hover / focus tooltip of a column. Decorative (aria-hidden): each column is a button whose name
// carries its figures, and each chart has a visually hidden table with the same numbers.

/** Height of the plotting area: the y-axis and the columns share it. */
export const PLOT_HEIGHT = "h-44";

export function ChartViewport({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <div className="grid min-w-min pt-2 pb-1">{children}</div>
    </div>
  );
}

export function YAxis({ ticks, format, className }: { ticks: number[]; format: (value: number) => string; className?: string }) {
  const top = ticks[ticks.length - 1];
  return (
    <div aria-hidden className={cn("relative shrink-0", PLOT_HEIGHT, className)}>
      {ticks.map((tick) => (
        <span
          key={tick}
          className="absolute right-0 translate-y-1/2 text-[11px] leading-none whitespace-nowrap text-ink-subtle tabular-nums"
          style={{ bottom: `${percentOf(tick, top)}%` }}
        >
          {format(tick)}
        </span>
      ))}
    </div>
  );
}

export function Gridlines({ ticks }: { ticks: number[] }) {
  const top = ticks[ticks.length - 1];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {ticks.map((tick, i) => (
        <span
          key={tick}
          className={cn("absolute inset-x-0 border-t", i === 0 ? "border-line-strong" : "border-line")}
          style={{ bottom: `${percentOf(tick, top)}%` }}
        />
      ))}
    </div>
  );
}

/** Shown at the top of the bar on hover and keyboard focus. */
export function ColumnTooltip({ bottom, align, children }: { bottom: number; align: "start" | "center" | "end"; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute z-10 rounded-lg bg-ink px-2.5 py-1.5 text-left text-xs whitespace-nowrap text-surface opacity-0 shadow-raised transition-opacity duration-150",
        "group-hover:opacity-100 group-focus-visible:opacity-100",
        align === "start" ? "left-0" : align === "end" ? "right-0" : "left-1/2 -translate-x-1/2",
      )}
      style={bottom > 60 ? { top: `calc(${100 - bottom}% + 0.5rem)` } : { bottom: `calc(${bottom}% + 0.5rem)` }}
    >
      {children}
    </span>
  );
}
